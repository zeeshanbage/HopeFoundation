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

private const val MONTH_COUNT = 12
private const val DEFAULT_REGISTER_COUNT = 4

private class HopeDatabaseHelper(context: Context) :
    SQLiteOpenHelper(context, "hope_foundation.db", null, 3) {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        createPerUserTables(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 3) {
            db.execSQL("DROP TABLE IF EXISTS donor_entries")
            db.execSQL("DROP TABLE IF EXISTS registers")
            db.execSQL("DROP TABLE IF EXISTS deleted_queue")
        }
        createPerUserTables(db)
    }

    private fun createPerUserTables(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS app_session (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS registers (
                user_id TEXT NOT NULL,
                id INTEGER NOT NULL,
                name TEXT NOT NULL,
                sort_order INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                dirty INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, id)
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS donor_entries (
                user_id TEXT NOT NULL,
                id TEXT NOT NULL,
                register_id INTEGER NOT NULL,
                row_order INTEGER NOT NULL,
                donor_name TEXT NOT NULL,
                amounts_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                dirty INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, id)
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_donor_entries_user_reg_order
            ON donor_entries (user_id, register_id, row_order)
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS deleted_queue (
                user_id TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                PRIMARY KEY (user_id, entity_type, entity_id)
            )
            """.trimIndent()
        )
    }
}

class HopeStorageModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val REQUEST_CREATE_FILE = 4101
        private const val REQUEST_OPEN_FILE = 4102
        private const val SESSION_KEY = "auth_session"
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

    private fun sanitizeAmountsArray(arr: JSONArray): JSONArray {
        val out = JSONArray()
        for (m in 0 until MONTH_COUNT) {
            if (m < arr.length() && !arr.isNull(m)) {
                val amt = arr.optDouble(m, Double.NaN)
                if (amt.isFinite() && amt >= 0.0) {
                    out.put(amt)
                } else {
                    out.put(JSONObject.NULL)
                }
            } else {
                out.put(JSONObject.NULL)
            }
        }
        return out
    }

    private fun seedUserRegistersIfEmpty(db: SQLiteDatabase, userId: String) {
        db.rawQuery(
            "SELECT COUNT(*) FROM registers WHERE user_id = ?",
            arrayOf(userId)
        ).use { cursor ->
            if (cursor.moveToFirst() && cursor.getInt(0) == 0) {
                for (i in 1..DEFAULT_REGISTER_COUNT) {
                    val cv = ContentValues().apply {
                        put("user_id", userId)
                        put("id", i)
                        put("name", "Register $i")
                        put("sort_order", i)
                        put("updated_at", 0L)
                        put("dirty", 0)
                    }
                    db.insert("registers", null, cv)
                }
            }
        }
    }

    @ReactMethod
    fun getSession(promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.readableDatabase
                var value: String? = null
                db.rawQuery(
                    "SELECT value FROM app_session WHERE key = ?",
                    arrayOf(SESSION_KEY)
                ).use { cursor ->
                    if (cursor.moveToFirst()) {
                        value = cursor.getString(0)
                    }
                }
                promise.resolve(value)
            } catch (e: Exception) {
                promise.reject("SESSION_READ_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun setSession(sessionJson: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.writableDatabase
                val cv = ContentValues().apply {
                    put("key", SESSION_KEY)
                    put("value", sessionJson)
                }
                db.insertWithOnConflict("app_session", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("SESSION_WRITE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun clearSession(promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.writableDatabase
                db.delete("app_session", "key = ?", arrayOf(SESSION_KEY))
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("SESSION_CLEAR_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun loadDatabase(userId: String, promise: Promise) {
        ioExecutor.execute {
            try {
                require(userId.isNotEmpty()) { "Missing userId." }
                val db = dbHelper.writableDatabase
                seedUserRegistersIfEmpty(db, userId)

                val regArr = Arguments.createArray()
                db.rawQuery(
                    "SELECT id, name, sort_order, updated_at, dirty FROM registers WHERE user_id = ? ORDER BY sort_order ASC, id ASC",
                    arrayOf(userId)
                ).use { cursor ->
                    while (cursor.moveToNext()) {
                        val map = Arguments.createMap().apply {
                            putInt("id", cursor.getInt(0))
                            putString("name", cursor.getString(1))
                            putInt("sortOrder", cursor.getInt(2))
                            putDouble("updatedAt", cursor.getLong(3).toDouble())
                            putBoolean("dirty", cursor.getInt(4) == 1)
                        }
                        regArr.pushMap(map)
                    }
                }

                val entryArr = Arguments.createArray()
                db.rawQuery(
                    "SELECT id, register_id, row_order, donor_name, amounts_json, updated_at, dirty FROM donor_entries WHERE user_id = ? ORDER BY register_id ASC, row_order ASC",
                    arrayOf(userId)
                ).use { cursor ->
                    while (cursor.moveToNext()) {
                        val amountsJson = cursor.getString(4)
                        val jsonArr = try { JSONArray(amountsJson) } catch (_: Exception) { JSONArray() }
                        val amountsMap = Arguments.createArray()
                        for (m in 0 until MONTH_COUNT) {
                            if (m < jsonArr.length() && !jsonArr.isNull(m)) {
                                val v = jsonArr.optDouble(m, Double.NaN)
                                if (v.isFinite() && v >= 0.0) amountsMap.pushDouble(v) else amountsMap.pushNull()
                            } else {
                                amountsMap.pushNull()
                            }
                        }

                        val map = Arguments.createMap().apply {
                            putString("id", cursor.getString(0))
                            putInt("registerId", cursor.getInt(1))
                            putInt("rowOrder", cursor.getInt(2))
                            putString("donorName", cursor.getString(3))
                            putArray("amounts", amountsMap)
                            putDouble("updatedAt", cursor.getLong(5).toDouble())
                            putBoolean("dirty", cursor.getInt(6) == 1)
                        }
                        entryArr.pushMap(map)
                    }
                }

                val deletedRegs = Arguments.createArray()
                val deletedEntries = Arguments.createArray()
                db.rawQuery(
                    "SELECT entity_type, entity_id FROM deleted_queue WHERE user_id = ?",
                    arrayOf(userId)
                ).use { cursor ->
                    while (cursor.moveToNext()) {
                        val type = cursor.getString(0)
                        val entityId = cursor.getString(1)
                        if (type == "register") {
                            deletedRegs.pushString(entityId)
                        } else if (type == "entry") {
                            deletedEntries.pushString(entityId)
                        }
                    }
                }

                val result = Arguments.createMap().apply {
                    putArray("registers", regArr)
                    putArray("entries", entryArr)
                    putArray("deletedRegisters", deletedRegs)
                    putArray("deletedEntries", deletedEntries)
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("DB_LOAD_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun upsertRegister(
        userId: String,
        id: Int,
        name: String,
        sortOrder: Int,
        updatedAt: Double,
        dirty: Boolean,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                require(userId.isNotEmpty() && id > 0) { "Invalid register id." }
                val cleanName = name.trim()
                require(cleanName.isNotEmpty()) { "Register name cannot be empty." }

                val db = dbHelper.writableDatabase
                val cv = ContentValues().apply {
                    put("user_id", userId)
                    put("id", id)
                    put("name", cleanName)
                    put("sort_order", sortOrder)
                    put("updated_at", updatedAt.toLong())
                    put("dirty", if (dirty) 1 else 0)
                }
                db.insertWithOnConflict("registers", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_UPSERT_REG_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun deleteRegister(userId: String, id: Int, queueSync: Boolean, promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.writableDatabase
                db.beginTransaction()
                try {
                    db.delete(
                        "donor_entries",
                        "user_id = ? AND register_id = ?",
                        arrayOf(userId, id.toString())
                    )
                    db.delete(
                        "registers",
                        "user_id = ? AND id = ?",
                        arrayOf(userId, id.toString())
                    )
                    if (queueSync) {
                        val dq = ContentValues().apply {
                            put("user_id", userId)
                            put("entity_type", "register")
                            put("entity_id", id.toString())
                        }
                        db.insertWithOnConflict("deleted_queue", null, dq, SQLiteDatabase.CONFLICT_REPLACE)
                    }
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_DELETE_REG_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun upsertEntry(
        userId: String,
        id: String,
        registerId: Int,
        rowOrder: Int,
        donorName: String,
        amountsJson: String,
        updatedAt: Double,
        dirty: Boolean,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                require(userId.isNotEmpty() && id.isNotEmpty()) { "Invalid entry id." }
                val cleanAmounts = sanitizeAmountsArray(JSONArray(amountsJson))
                val db = dbHelper.writableDatabase
                val cv = ContentValues().apply {
                    put("user_id", userId)
                    put("id", id)
                    put("register_id", registerId)
                    put("row_order", rowOrder)
                    put("donor_name", donorName)
                    put("amounts_json", cleanAmounts.toString())
                    put("updated_at", updatedAt.toLong())
                    put("dirty", if (dirty) 1 else 0)
                }
                db.insertWithOnConflict("donor_entries", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_UPSERT_ENTRY_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun deleteEntry(userId: String, id: String, queueSync: Boolean, promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.writableDatabase
                db.beginTransaction()
                try {
                    db.delete("donor_entries", "user_id = ? AND id = ?", arrayOf(userId, id))
                    if (queueSync) {
                        val dq = ContentValues().apply {
                            put("user_id", userId)
                            put("entity_type", "entry")
                            put("entity_id", id)
                        }
                        db.insertWithOnConflict("deleted_queue", null, dq, SQLiteDatabase.CONFLICT_REPLACE)
                    }
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_DELETE_ENTRY_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun saveRegisterEntries(
        userId: String,
        registerId: Int,
        entriesJson: String,
        dirty: Boolean,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                val arr = JSONArray(entriesJson)
                val db = dbHelper.writableDatabase
                db.beginTransaction()
                try {
                    val existingIds = mutableSetOf<String>()
                    db.rawQuery(
                        "SELECT id FROM donor_entries WHERE user_id = ? AND register_id = ?",
                        arrayOf(userId, registerId.toString())
                    ).use { cursor ->
                        while (cursor.moveToNext()) {
                            existingIds.add(cursor.getString(0))
                        }
                    }

                    val nextIds = mutableSetOf<String>()
                    for (i in 0 until arr.length()) {
                        val obj = arr.getJSONObject(i)
                        val id = obj.getString("id")
                        nextIds.add(id)
                        val rowOrder = obj.getInt("rowOrder")
                        val donorName = obj.optString("donorName", "")
                        val cleanAmounts = sanitizeAmountsArray(obj.getJSONArray("amounts"))
                        val updatedAt = obj.optLong("updatedAt", System.currentTimeMillis())

                        val cv = ContentValues().apply {
                            put("user_id", userId)
                            put("id", id)
                            put("register_id", registerId)
                            put("row_order", rowOrder)
                            put("donor_name", donorName)
                            put("amounts_json", cleanAmounts.toString())
                            put("updated_at", updatedAt)
                            put("dirty", if (dirty) 1 else 0)
                        }
                        db.insertWithOnConflict("donor_entries", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
                    }

                    for (oldId in existingIds) {
                        if (!nextIds.contains(oldId)) {
                            db.delete("donor_entries", "user_id = ? AND id = ?", arrayOf(userId, oldId))
                            if (dirty) {
                                val dq = ContentValues().apply {
                                    put("user_id", userId)
                                    put("entity_type", "entry")
                                    put("entity_id", oldId)
                                }
                                db.insertWithOnConflict("deleted_queue", null, dq, SQLiteDatabase.CONFLICT_REPLACE)
                            }
                        }
                    }

                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_SAVE_ENTRIES_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun replaceFullDatabase(
        userId: String,
        registersJson: String,
        entriesJson: String,
        dirty: Boolean,
        promise: Promise
    ) {
        ioExecutor.execute {
            try {
                val regArr = JSONArray(registersJson)
                val entryArr = JSONArray(entriesJson)
                val db = dbHelper.writableDatabase
                db.beginTransaction()
                try {
                    db.delete("donor_entries", "user_id = ?", arrayOf(userId))
                    db.delete("registers", "user_id = ?", arrayOf(userId))
                    db.delete("deleted_queue", "user_id = ?", arrayOf(userId))

                    for (i in 0 until regArr.length()) {
                        val obj = regArr.getJSONObject(i)
                        val cv = ContentValues().apply {
                            put("user_id", userId)
                            put("id", obj.getInt("id"))
                            put("name", obj.getString("name"))
                            put("sort_order", obj.optInt("sortOrder", i + 1))
                            put("updated_at", obj.optLong("updatedAt", System.currentTimeMillis()))
                            put("dirty", if (dirty) 1 else 0)
                        }
                        db.insert("registers", null, cv)
                    }

                    for (i in 0 until entryArr.length()) {
                        val obj = entryArr.getJSONObject(i)
                        val cleanAmounts = sanitizeAmountsArray(obj.getJSONArray("amounts"))
                        val cv = ContentValues().apply {
                            put("user_id", userId)
                            put("id", obj.getString("id"))
                            put("register_id", obj.getInt("registerId"))
                            put("row_order", obj.getInt("rowOrder"))
                            put("donor_name", obj.optString("donorName", ""))
                            put("amounts_json", cleanAmounts.toString())
                            put("updated_at", obj.optLong("updatedAt", System.currentTimeMillis()))
                            put("dirty", if (dirty) 1 else 0)
                        }
                        db.insert("donor_entries", null, cv)
                    }

                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_REPLACE_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun markSynced(userId: String, promise: Promise) {
        ioExecutor.execute {
            try {
                val db = dbHelper.writableDatabase
                db.beginTransaction()
                try {
                    val regCv = ContentValues().apply { put("dirty", 0) }
                    db.update("registers", regCv, "user_id = ? AND dirty = 1", arrayOf(userId))
                    val entryCv = ContentValues().apply { put("dirty", 0) }
                    db.update("donor_entries", entryCv, "user_id = ? AND dirty = 1", arrayOf(userId))
                    db.delete("deleted_queue", "user_id = ?", arrayOf(userId))
                    db.setTransactionSuccessful()
                } finally {
                    db.endTransaction()
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("DB_MARK_SYNCED_ERROR", e.message, e)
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
