package com.hopefoundation.register

import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.net.Uri
import android.provider.OpenableColumns
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.concurrent.Executors

private const val REGISTER_COUNT = 10
private const val MONTH_COUNT = 12
private const val DONOR_COUNT = 100

private class HopeDatabaseHelper(context: Context) :
    SQLiteOpenHelper(context, "hope_foundation.db", null, 1) {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS donations (
                register_id INTEGER NOT NULL,
                month_index INTEGER NOT NULL,
                donor_index INTEGER NOT NULL,
                amount REAL NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (register_id, month_index, donor_index)
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS sheet_meta (
                register_id INTEGER NOT NULL,
                month_index INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (register_id, month_index)
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        // Future schema migrations go here without dropping existing data
    }
}

class HopeStorageModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val REQUEST_CREATE_FILE = 4101
        private const val REQUEST_OPEN_FILE = 4102
    }

    private val dbHelper = HopeDatabaseHelper(reactContext.applicationContext)
    private val ioExecutor = Executors.newSingleThreadExecutor()

    private var pendingExportPromise: Promise? = null
    private var pendingExportContent: String? = null
    private var pendingOpenPromise: Promise? = null

    private val activityEventListener = object : BaseActivityEventListener() {
        override fun onActivityResult(
            activity: Activity,
            requestCode: Int,
            resultCode: Int,
            data: Intent?
        ) {
            if (requestCode == REQUEST_CREATE_FILE) {
                val promise = pendingExportPromise
                val content = pendingExportContent
                pendingExportPromise = null
                pendingExportContent = null
                if (promise == null) return

                if (resultCode != Activity.RESULT_OK || data?.data == null) {
                    val result = Arguments.createMap().apply {
                        putBoolean("saved", false)
                        putBoolean("cancelled", true)
                    }
                    promise.resolve(result)
                    return
                }

                val uri = data.data!!
                ioExecutor.execute {
                    try {
                        reactApplicationContext.contentResolver.openOutputStream(uri)?.use { out ->
                            out.write((content ?: "").toByteArray(StandardCharsets.UTF_8))
                            out.flush()
                        } ?: throw IllegalStateException("Unable to open destination file stream.")

                        val result = Arguments.createMap().apply {
                            putBoolean("saved", true)
                            putBoolean("cancelled", false)
                            putString("fileName", resolveDisplayName(uri))
                        }
                        promise.resolve(result)
                    } catch (e: Exception) {
                        promise.reject("EXPORT_ERROR", e.message, e)
                    }
                }
            } else if (requestCode == REQUEST_OPEN_FILE) {
                val promise = pendingOpenPromise
                pendingOpenPromise = null
                if (promise == null) return

                if (resultCode != Activity.RESULT_OK || data?.data == null) {
                    val result = Arguments.createMap().apply {
                        putBoolean("cancelled", true)
                    }
                    promise.resolve(result)
                    return
                }

                val uri = data.data!!
                ioExecutor.execute {
                    try {
                        val content = reactApplicationContext.contentResolver
                            .openInputStream(uri)?.use { input ->
                                input.readBytes().toString(StandardCharsets.UTF_8)
                            } ?: throw IllegalStateException("Unable to read selected backup file.")

                        val result = Arguments.createMap().apply {
                            putBoolean("cancelled", false)
                            putString("content", content)
                            putString("fileName", resolveDisplayName(uri))
                        }
                        promise.resolve(result)
                    } catch (e: Exception) {
                        promise.reject("OPEN_ERROR", e.message, e)
                    }
                }
            }
        }
    }

    init {
        reactContext.addActivityEventListener(activityEventListener)
    }

    override fun getName(): String = "HopeStorageModule"

    private fun resolveDisplayName(uri: Uri): String {
        var name = "file"
        reactApplicationContext.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0 && cursor.moveToFirst()) {
                name = cursor.getString(idx) ?: name
            }
        }
        return name
    }

    private fun validateIndices(registerId: Int, monthIndex: Int, donorIndex: Int? = null) {
        require(registerId in 1..REGISTER_COUNT) { "Invalid registerId: $registerId" }
        require(monthIndex in 0 until MONTH_COUNT) { "Invalid monthIndex: $monthIndex" }
        if (donorIndex != null) {
            require(donorIndex in 0 until DONOR_COUNT) { "Invalid donorIndex: $donorIndex" }
        }
    }

    @ReactMethod
    fun getAllData(promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.readableDatabase
                val matrix = Array(REGISTER_COUNT + 1) {
                    Array(MONTH_COUNT) {
                        arrayOfNulls<Double>(DONOR_COUNT)
                    }
                }

                db.rawQuery(
                    "SELECT register_id, month_index, donor_index, amount FROM donations",
                    null
                ).use { cursor ->
                    while (cursor.moveToNext()) {
                        val r = cursor.getInt(0)
                        val m = cursor.getInt(1)
                        val d = cursor.getInt(2)
                        val amt = cursor.getDouble(3)
                        if (r in 1..REGISTER_COUNT && m in 0 until MONTH_COUNT && d in 0 until DONOR_COUNT) {
                            if (amt >= 0.0 && amt.isFinite()) {
                                matrix[r][m][d] = amt
                            }
                        }
                    }
                }

                val rootMap = Arguments.createMap()
                for (r in 1..REGISTER_COUNT) {
                    val regMap = Arguments.createMap()
                    for (m in 0 until MONTH_COUNT) {
                        val arr = Arguments.createArray()
                        for (d in 0 until DONOR_COUNT) {
                            val v = matrix[r][m][d]
                            if (v == null) {
                                arr.pushNull()
                            } else {
                                arr.pushDouble(v)
                            }
                        }
                        regMap.putArray(m.toString(), arr)
                    }
                    rootMap.putMap(r.toString(), regMap)
                }

                promise.resolve(rootMap)
            } catch (e: Exception) {
                promise.reject("DB_READ_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun setDonorAmount(
        registerId: Int,
        monthIndex: Int,
        donorIndex: Int,
        amount: Double,
        isNull: Boolean,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                validateIndices(registerId, monthIndex, donorIndex)
                if (!isNull && (!amount.isFinite() || amount < 0.0)) {
                    throw IllegalArgumentException("Negative or invalid donation amount.")
                }

                val db = dbHelper.writableDatabase
                val now = System.currentTimeMillis()
                db.beginTransaction()
                try {
                    if (isNull) {
                        db.delete(
                            "donations",
                            "register_id = ? AND month_index = ? AND donor_index = ?",
                            arrayOf(registerId.toString(), monthIndex.toString(), donorIndex.toString())
                        )
                    } else {
                        val cv = ContentValues().apply {
                            put("register_id", registerId)
                            put("month_index", monthIndex)
                            put("donor_index", donorIndex)
                            put("amount", amount)
                            put("updated_at", now)
                        }
                        db.insertWithOnConflict("donations", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
                    }

                    val meta = ContentValues().apply {
                        put("register_id", registerId)
                        put("month_index", monthIndex)
                        put("updated_at", now)
                    }
                    db.insertWithOnConflict("sheet_meta", null, meta, SQLiteDatabase.CONFLICT_REPLACE)
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_WRITE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun saveMonthSheet(
        registerId: Int,
        monthIndex: Int,
        amountsJson: String,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                validateIndices(registerId, monthIndex)
                val arr = JSONArray(amountsJson)
                require(arr.length() == DONOR_COUNT) { "Expected $DONOR_COUNT donor entries." }

                val db = dbHelper.writableDatabase
                val now = System.currentTimeMillis()
                db.beginTransaction()
                try {
                    db.delete(
                        "donations",
                        "register_id = ? AND month_index = ?",
                        arrayOf(registerId.toString(), monthIndex.toString())
                    )
                    for (d in 0 until DONOR_COUNT) {
                        if (!arr.isNull(d)) {
                            val valNum = arr.getDouble(d)
                            if (valNum.isFinite() && valNum >= 0.0) {
                                val cv = ContentValues().apply {
                                    put("register_id", registerId)
                                    put("month_index", monthIndex)
                                    put("donor_index", d)
                                    put("amount", valNum)
                                    put("updated_at", now)
                                }
                                db.insert("donations", null, cv)
                            }
                        }
                    }
                    val meta = ContentValues().apply {
                        put("register_id", registerId)
                        put("month_index", monthIndex)
                        put("updated_at", now)
                    }
                    db.insertWithOnConflict("sheet_meta", null, meta, SQLiteDatabase.CONFLICT_REPLACE)
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_SAVE_SHEET_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun copyForwardMonth(registerId: Int, fromMonthIndex: Int, promise: Promise) {
        ioExecutor.execute {
            try {
                require(registerId in 1..REGISTER_COUNT) { "Invalid registerId: $registerId" }
                require(fromMonthIndex in 0 until (MONTH_COUNT - 1)) {
                    "Copy Forward is not allowed from December."
                }
                val toMonthIndex = fromMonthIndex + 1

                val db = dbHelper.writableDatabase
                val now = System.currentTimeMillis()
                val copiedValues = arrayOfNulls<Double>(DONOR_COUNT)

                db.beginTransaction()
                try {
                    db.rawQuery(
                        "SELECT donor_index, amount FROM donations WHERE register_id = ? AND month_index = ?",
                        arrayOf(registerId.toString(), fromMonthIndex.toString())
                    ).use { cursor ->
                        while (cursor.moveToNext()) {
                            val d = cursor.getInt(0)
                            val amt = cursor.getDouble(1)
                            if (d in 0 until DONOR_COUNT && amt.isFinite() && amt >= 0.0) {
                                copiedValues[d] = amt
                            }
                        }
                    }

                    db.delete(
                        "donations",
                        "register_id = ? AND month_index = ?",
                        arrayOf(registerId.toString(), toMonthIndex.toString())
                    )

                    for (d in 0 until DONOR_COUNT) {
                        val amt = copiedValues[d]
                        if (amt != null) {
                            val cv = ContentValues().apply {
                                put("register_id", registerId)
                                put("month_index", toMonthIndex)
                                put("donor_index", d)
                                put("amount", amt)
                                put("updated_at", now)
                            }
                            db.insert("donations", null, cv)
                        }
                    }

                    val meta = ContentValues().apply {
                        put("register_id", registerId)
                        put("month_index", toMonthIndex)
                        put("updated_at", now)
                    }
                    db.insertWithOnConflict("sheet_meta", null, meta, SQLiteDatabase.CONFLICT_REPLACE)
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }

                val result = Arguments.createArray()
                for (d in 0 until DONOR_COUNT) {
                    val amt = copiedValues[d]
                    if (amt == null) result.pushNull() else result.pushDouble(amt)
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("DB_COPY_FORWARD_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun clearMonthSheet(registerId: Int, monthIndex: Int, promise: Promise) {
        ioExecutor.execute {
            try {
                validateIndices(registerId, monthIndex)
                val db = dbHelper.writableDatabase
                val now = System.currentTimeMillis()
                db.beginTransaction()
                try {
                    db.delete(
                        "donations",
                        "register_id = ? AND month_index = ?",
                        arrayOf(registerId.toString(), monthIndex.toString())
                    )
                    val meta = ContentValues().apply {
                        put("register_id", registerId)
                        put("month_index", monthIndex)
                        put("updated_at", now)
                    }
                    db.insertWithOnConflict("sheet_meta", null, meta, SQLiteDatabase.CONFLICT_REPLACE)
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_CLEAR_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun restoreFullBackup(registersJson: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val root = JSONObject(registersJson)
                val db = dbHelper.writableDatabase
                val now = System.currentTimeMillis()

                db.beginTransaction()
                try {
                    db.delete("donations", null, null)
                    db.delete("sheet_meta", null, null)

                    for (r in 1..REGISTER_COUNT) {
                        val regObj = root.optJSONObject(r.toString()) ?: continue
                        for (m in 0 until MONTH_COUNT) {
                            val monthArr = regObj.optJSONArray(m.toString()) ?: continue
                            require(monthArr.length() == DONOR_COUNT) {
                                "Invalid donor count in Register $r Month $m"
                            }
                            for (d in 0 until DONOR_COUNT) {
                                if (!monthArr.isNull(d)) {
                                    val amt = monthArr.getDouble(d)
                                    require(amt.isFinite() && amt >= 0.0) {
                                        "Invalid donor amount in Register $r Month $m Donor ${d + 1}"
                                    }
                                    val cv = ContentValues().apply {
                                        put("register_id", r)
                                        put("month_index", m)
                                        put("donor_index", d)
                                        put("amount", amt)
                                        put("updated_at", now)
                                    }
                                    db.insert("donations", null, cv)
                                }
                            }
                            val meta = ContentValues().apply {
                                put("register_id", r)
                                put("month_index", m)
                                put("updated_at", now)
                            }
                            db.insert("sheet_meta", null, meta)
                        }
                    }

                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_RESTORE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun saveFileWithPicker(
        suggestedFileName: String,
        mimeType: String,
        content: String,
        promise: Promise
    ) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "App window is not ready.")
            return
        }
        if (pendingExportPromise != null) {
            promise.reject("BUSY", "Another file export is already in progress.")
            return
        }
        pendingExportPromise = promise
        pendingExportContent = content

        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mimeType
            putExtra(Intent.EXTRA_TITLE, suggestedFileName)
        }
        try {
            activity.startActivityForResult(intent, REQUEST_CREATE_FILE)
        } catch (e: Exception) {
            pendingExportPromise = null
            pendingExportContent = null
            promise.reject("PICKER_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openFileWithPicker(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "App window is not ready.")
            return
        }
        if (pendingOpenPromise != null) {
            promise.reject("BUSY", "Another file selection is already in progress.")
            return
        }
        pendingOpenPromise = promise

        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain", "*/*"))
        }
        try {
            activity.startActivityForResult(intent, REQUEST_OPEN_FILE)
        } catch (e: Exception) {
            pendingOpenPromise = null
            promise.reject("PICKER_ERROR", e.message, e)
        }
    }

    private fun getSnapshotsDir(): File {
        val dir = File(reactApplicationContext.filesDir, "backups")
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    private fun sanitizeFileName(fileName: String): String {
        val base = File(fileName).name
        require(base.isNotEmpty() && !base.contains("..")) { "Invalid backup file name." }
        return base
    }

    @ReactMethod
    fun saveLocalSnapshot(fileName: String, content: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val safeName = sanitizeFileName(fileName)
                val target = File(getSnapshotsDir(), safeName)
                target.writeText(content, StandardCharsets.UTF_8)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("SNAPSHOT_SAVE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun listLocalSnapshots(promise: Promise) {
        ioExecutor.execute {
            try {
                val files = getSnapshotsDir().listFiles()
                    ?.filter { it.isFile && it.name.endsWith(".json") }
                    ?.sortedByDescending { it.lastModified() }
                    ?: emptyList()

                val arr = Arguments.createArray()
                for (f in files) {
                    val map = Arguments.createMap().apply {
                        putString("fileName", f.name)
                        putDouble("sizeBytes", f.length().toDouble())
                        putDouble("modifiedAt", f.lastModified().toDouble())
                    }
                    arr.pushMap(map)
                }
                promise.resolve(arr)
            } catch (e: Exception) {
                promise.reject("SNAPSHOT_LIST_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun readLocalSnapshot(fileName: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val safeName = sanitizeFileName(fileName)
                val target = File(getSnapshotsDir(), safeName)
                require(target.exists() && target.isFile) { "Snapshot not found." }
                promise.resolve(target.readText(StandardCharsets.UTF_8))
            } catch (e: Exception) {
                promise.reject("SNAPSHOT_READ_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun deleteLocalSnapshot(fileName: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val safeName = sanitizeFileName(fileName)
                val target = File(getSnapshotsDir(), safeName)
                if (target.exists()) {
                    target.delete()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("SNAPSHOT_DELETE_ERROR", e.message, e)
            }
        }
    }
}

class HopeStoragePackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(HopeStorageModule(reactContext))
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}

