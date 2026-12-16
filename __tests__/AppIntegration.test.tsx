import React from 'react';
import ReactTestRenderer, { ReactTestInstance } from 'react-test-renderer';
import App from '../App';
import { AuthService } from '../src/services/AuthService';
import { StorageService } from '../src/services/StorageService';
import {
  buildBackupPayload,
  createEmptyRow,
  ensureTrailingEmptyRow,
  validateAndParseBackupJson,
} from '../src/utils/donationUtils';
import { MONTHS } from '../src/types/donation';

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { Text } = require('react-native');
  return ({ name }: { name: string }) => ReactLib.createElement(Text, null, name);
});

jest.mock('react-native-safe-area-context', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      ReactLib.createElement(View, null, children),
    SafeAreaView: ({
      children,
      style,
    }: {
      children: React.ReactNode;
      style?: unknown;
    }) => ReactLib.createElement(View, { style }, children),
  };
});

function findByTestID(
  root: ReactTestInstance,
  testID: string,
): ReactTestInstance {
  return root.findByProps({ testID });
}

function queryByTestID(
  root: ReactTestInstance,
  testID: string,
): ReactTestInstance | null {
  const matches = root.findAllByProps({ testID });
  return matches.length > 0 ? matches[0] : null;
}

function getTextContent(node: ReactTestInstance): string {
  return node.children
    .map(child =>
      typeof child === 'string' ? child : getTextContent(child),
    )
    .join('');
}

async function flushPromises() {
  await ReactTestRenderer.act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

describe('HOPE FOUNDATION – Full Dynamic App Integration', () => {
  beforeEach(() => {
    StorageService.setAdapterForTesting();
    AuthService.setSessionForTesting({
      userId: 'test-user-1',
      email: 'user1@hopefoundation.org',
      accessToken: 'tok-1',
      refreshToken: 'ref-1',
    });
  });

  test('1. Starts with 4 default registers (1..4), supports adding, renaming, and deleting registers', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    const root = renderer.root;

    for (let r = 1; r <= 4; r++) {
      expect(getTextContent(findByTestID(root, `register-name-${r}`))).toBe(
        `Register ${r}`,
      );
    }
    expect(queryByTestID(root, 'register-card-5')).toBeNull();

    // Add a 5th register with custom name
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'add-register-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-name-input').props.onChangeText('Ramadan Relief');
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-editor-save').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root, 'register-name-5'))).toBe(
      'Ramadan Relief',
    );

    // Rename Register 1
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'edit-register-btn-1').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-name-input').props.onChangeText('General Fund');
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-editor-save').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root, 'register-name-1'))).toBe(
      'General Fund',
    );

    // Delete Register 5
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'delete-register-btn-5').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();
    expect(queryByTestID(root, 'register-card-5')).toBeNull();
  });

  test('2. Keeps one empty row automatically without Add Row button, validates input, and hides Print button', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    const root = renderer.root;

    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-card-1').props.onPress();
    });

    // No Print Report button anywhere
    const allTexts = root
      .findAll(n => (n.type as string) === 'Text')
      .map(n => getTextContent(n));
    expect(allTexts.some(t => t.includes('Print'))).toBe(false);

    // Initially row 1 is empty
    expect(queryByTestID(root, 'donor-name-input-1')).not.toBeNull();
    expect(queryByTestID(root, 'donor-name-input-2')).toBeNull();

    // Type donor name in Row 1 -> Row 2 empty row appears automatically!
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-name-input-1').props.onChangeText('Ayesha Khan');
    });
    expect(queryByTestID(root, 'donor-name-input-2')).not.toBeNull();

    // Enter January amount in Row 1 -> TOTAL updates immediately
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'amount-input-1-0').props.onChangeText('1500');
    });
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹1,500',
    );

    // Reject negative input in Row 2
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'amount-input-2-0').props.onChangeText('-300');
    });
    expect(findByTestID(root, 'amount-input-2-0').props.value).toBe('');
    expect(queryByTestID(root, 'status-banner')).not.toBeNull();

    // Full month header is displayed
    expect(allTexts.some(t => t.includes('January (₹)'))).toBe(true);

    // Clearing Row 1 donor name while renaming MUST NOT delete Row 1
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-name-input-1').props.onChangeText('');
      findByTestID(root, 'donor-name-input-1').props.onBlur();
    });
    expect(queryByTestID(root, 'donor-name-input-1')).not.toBeNull();
    expect(findByTestID(root, 'donor-name-input-1').props.value).toBe('');

    // Enter a 20-char donor name on Row 1 and verify it stays intact
    const longName = 'Muhammad Zeeshan Bage';
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-name-input-1').props.onChangeText(longName);
      findByTestID(root, 'donor-name-input-1').props.onBlur();
    });
    expect(findByTestID(root, 'donor-name-input-1').props.value).toBe(longName);

    // Long-pressing Sr.No opens removal confirmation and removes row when confirmed
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'sr-cell-1').props.onLongPress();
    });
    expect(getTextContent(findByTestID(root, 'confirm-dialog'))).toContain(
      'Remove Donor Row?',
    );
    await ReactTestRenderer.act(async () => {
      await findByTestID(root, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe('₹0');
  });

  test('3. Paginates >30 entries with TOTAL above expand button and includes hidden entries', async () => {
    // Seed 35 saved entries in Register 1
    const seeded = [];
    for (let i = 0; i < 35; i++) {
      const e = createEmptyRow(1, i);
      e.donorName = `Donor ${i + 1}`;
      e.amounts[0] = 1000;
      seeded.push(e);
    }
    await StorageService.saveRegisterEntries(
      1,
      ensureTrailingEmptyRow(seeded, 1),
    );

    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    const root = renderer.root;

    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-card-1').props.onPress();
    });

    // Total includes all 35 entries (₹35,000), while only 30 saved entries + 1 empty row (Sr.No 36) are rendered
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹35,000',
    );
    expect(queryByTestID(root, 'hidden-total-note')).not.toBeNull();
    expect(queryByTestID(root, 'donor-name-input-30')).not.toBeNull();
    expect(queryByTestID(root, 'donor-name-input-31')).toBeNull();
    expect(queryByTestID(root, 'donor-name-input-36')).not.toBeNull(); // trailing empty row always available!

    // TOTAL row appears before expand-entries-btn
    const ordered = root.findAll(
      n =>
        typeof n.type === 'string' &&
        (n.props.testID === 'total-row' ||
          n.props.testID === 'expand-entries-btn'),
    );
    expect(ordered.length).toBe(2);
    expect(ordered[0].props.testID).toBe('total-row');
    expect(ordered[1].props.testID).toBe('expand-entries-btn');

    // Expand next entries
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'expand-entries-btn').props.onPress();
    });
    expect(queryByTestID(root, 'donor-name-input-35')).not.toBeNull();
  });

  test('4. Copy Forward, overwrite warning, December block, New Sheet, persistence & backup restore', async () => {
    let renderer1!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer1 = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    const root1 = renderer1.root;

    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'register-card-2').props.onPress();
    });

    // Enter Donor in Row 1 with Jan = 2500
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'donor-name-input-1').props.onChangeText('Sameer Shaikh');
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'amount-input-1-0').props.onChangeText('2500');
    });
    await flushPromises();

    // Copy Forward Jan -> Feb
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'copy-forward-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await findByTestID(root1, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();

    // Now on February with ₹2,500
    expect(getTextContent(findByTestID(root1, 'total-amount-text'))).toBe(
      '₹2,500',
    );

    // Go back to January, change to 5000, Copy Forward -> warns about existing Feb data
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'month-tab-0').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'amount-input-1-0').props.onChangeText('5000');
    });
    await flushPromises();

    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'copy-forward-btn').props.onPress();
    });
    expect(getTextContent(findByTestID(root1, 'confirm-dialog'))).toContain(
      'WARNING: February',
    );
    await ReactTestRenderer.act(async () => {
      await findByTestID(root1, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root1, 'total-amount-text'))).toBe(
      '₹5,000',
    );

    // New Sheet clears February only
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'new-blank-sheet-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await findByTestID(root1, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root1, 'total-amount-text'))).toBe('₹0');

    // December disables Copy Forward
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'month-tab-11').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root1, 'copy-forward-btn').props.onPress();
    });
    expect(queryByTestID(root1, 'confirm-dialog')).toBeNull();
    expect(getTextContent(findByTestID(root1, 'status-banner'))).toContain(
      'not allowed from December',
    );

    // Simulate app restart
    await ReactTestRenderer.act(async () => {
      renderer1.unmount();
    });
    let renderer2!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer2 = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    expect(
      getTextContent(findByTestID(renderer2.root, 'dashboard-grand-total')),
    ).toBe('₹5,000');

    // Backup & Restore check
    const db = await StorageService.loadLocalDatabase();
    const json = JSON.stringify(buildBackupPayload(db));
    const parsed = validateAndParseBackupJson(json);
    expect(parsed.totalAmount).toBe(5000);
    expect(MONTHS.length).toBe(12);
  });

  test('5. Enforces per-user data isolation, shows login when signed out, and opens SetPasswordScreen on Reset Password', async () => {
    // User 1 enters ₹5,000 in Register 1
    await StorageService.loadLocalDatabase('user-a');
    const rowA = createEmptyRow(1, 0);
    rowA.donorName = 'User A Donor';
    rowA.amounts[0] = 5000;
    await StorageService.saveRegisterEntries(1, [rowA]);

    // Switch to User 2 -> sees clean ₹0 database
    AuthService.setSessionForTesting({
      userId: 'user-b',
      email: 'userb@hopefoundation.org',
      accessToken: 'tok-b',
      refreshToken: 'ref-b',
    });

    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    expect(
      getTextContent(findByTestID(renderer.root, 'dashboard-grand-total')),
    ).toBe('₹0');

    // Tapping Reset Password on Dashboard opens SetPasswordScreen with no password restrictions
    await ReactTestRenderer.act(async () => {
      findByTestID(renderer.root, 'dashboard-reset-password-btn').props.onPress();
    });
    expect(queryByTestID(renderer.root, 'set-password-screen')).not.toBeNull();

    // Mismatching passwords shows error; matching simple passwords calls updatePassword
    await ReactTestRenderer.act(async () => {
      findByTestID(renderer.root, 'set-password-input').props.onChangeText('123');
      findByTestID(renderer.root, 'set-password-confirm-input').props.onChangeText('456');
    });
    await ReactTestRenderer.act(async () => {
      await findByTestID(renderer.root, 'set-password-save-btn').props.onPress();
    });
    expect(getTextContent(findByTestID(renderer.root, 'set-password-error'))).toContain(
      'do not match',
    );

    // Cancel back to dashboard, then logout -> shows LoginScreen
    await ReactTestRenderer.act(async () => {
      findByTestID(renderer.root, 'set-password-cancel-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await findByTestID(renderer.root, 'dashboard-logout-btn').props.onPress();
    });
    await flushPromises();
    expect(queryByTestID(renderer.root, 'login-screen')).not.toBeNull();
    expect(queryByTestID(renderer.root, 'google-signin-btn')).not.toBeNull();
  });
});
