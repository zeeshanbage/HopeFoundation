import React from 'react';
import ReactTestRenderer, { ReactTestInstance } from 'react-test-renderer';
import App from '../App';
import { StorageService } from '../src/services/StorageService';
import {
  buildBackupPayload,
  validateAndParseBackupJson,
} from '../src/utils/donationUtils';
import { MONTHS, REGISTER_COUNT } from '../src/types/donation';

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

describe('HOPE FOUNDATION – Full App Integration', () => {
  beforeEach(() => {
    StorageService.setAdapterForTesting();
  });

  test('1-2. Displays all 10 registers and opens any register with all 12 months', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();

    const root = renderer.root;
    for (let r = 1; r <= REGISTER_COUNT; r++) {
      expect(queryByTestID(root, `register-card-${r}`)).not.toBeNull();
    }

    // Open Register 4
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-card-4').props.onPress();
    });
    expect(getTextContent(findByTestID(root, 'register-title'))).toBe(
      'Register 4',
    );

    // Verify all 12 monthly tabs exist
    for (let m = 0; m < MONTHS.length; m++) {
      expect(queryByTestID(root, `month-tab-${m}`)).not.toBeNull();
    }

    // Navigate back to dashboard
    await ReactTestRenderer.act(async () => {
      await findByTestID(root, 'back-to-dashboard-btn').props.onPress();
    });
    expect(queryByTestID(root, 'dashboard-screen')).not.toBeNull();
  });

  test('3-7. Starts with 30 donor columns, expands 30->60->90->100 without losing data, includes hidden values in TOTAL above "+" button', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    const root = renderer.root;

    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-card-1').props.onPress();
    });

    // Initially 30 donor columns visible, Donor 31 hidden
    expect(queryByTestID(root, 'donor-input-1')).not.toBeNull();
    expect(queryByTestID(root, 'donor-input-30')).not.toBeNull();
    expect(queryByTestID(root, 'donor-input-31')).toBeNull();

    // Verify TOTAL row appears before "+" button in rendered tree order
    const allTestIdNodes = root.findAll(
      node =>
        typeof node.type === 'string' &&
        (node.props.testID === 'total-row' ||
          node.props.testID === 'expand-columns-btn'),
    );
    expect(allTestIdNodes.length).toBe(2);
    expect(allTestIdNodes[0].props.testID).toBe('total-row');
    expect(allTestIdNodes[1].props.testID).toBe('expand-columns-btn');

    // Enter amount in Donor 1
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-1').props.onChangeText('1500');
    });
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹1,500',
    );

    // Reject negative and invalid inputs
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-2').props.onChangeText('-200');
    });
    expect(findByTestID(root, 'donor-input-2').props.value).toBe('');
    expect(queryByTestID(root, 'status-banner')).not.toBeNull();

    // Expand +30 -> 60
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'expand-columns-btn').props.onPress();
    });
    expect(queryByTestID(root, 'donor-input-60')).not.toBeNull();
    expect(queryByTestID(root, 'donor-input-61')).toBeNull();
    expect(findByTestID(root, 'donor-input-1').props.value).toBe('1500');

    // Enter amount in Donor 45 (will be hidden if collapsed!)
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-45').props.onChangeText('3500');
    });
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹5,000',
    );

    // Expand +30 -> 90, then +10 -> 100
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'expand-columns-btn').props.onPress();
    });
    expect(queryByTestID(root, 'donor-input-90')).not.toBeNull();
    expect(queryByTestID(root, 'donor-input-91')).toBeNull();

    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'expand-columns-btn').props.onPress();
    });
    expect(queryByTestID(root, 'donor-input-100')).not.toBeNull();
    expect(queryByTestID(root, 'all-donors-visible-badge')).not.toBeNull();

    // Enter amount in Donor 100
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-100').props.onChangeText('120000');
    });
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹1,25,000',
    );

    // Collapse back to 30 and verify Donor 45 & Donor 100 hidden amounts are still in TOTAL
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'collapse-columns-btn').props.onPress();
    });
    expect(queryByTestID(root, 'donor-input-31')).toBeNull();
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹1,25,000',
    );
    expect(queryByTestID(root, 'hidden-total-note')).not.toBeNull();
  });

  test('8-10. Copy Forward copies all 100 columns, warns on existing data, opens next month, disables on December; New Blank Sheet isolates clearing', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();
    const root = renderer.root;

    // Open Register 2
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'register-card-2').props.onPress();
    });

    // Enter Donor 1 = 1000 and expand to Donor 100 = 2000 in January
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-1').props.onChangeText('1000');
      findByTestID(root, 'expand-columns-btn').props.onPress();
      findByTestID(root, 'expand-columns-btn').props.onPress();
      findByTestID(root, 'expand-columns-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-100').props.onChangeText('2000');
    });
    await flushPromises();

    // Collapse back to 30 before Copy Forward so Donor 100 is hidden
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'collapse-columns-btn').props.onPress();
    });

    // Copy Forward January -> February
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'copy-forward-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await findByTestID(root, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();

    // Automatically opened February with both visible (1000) and hidden (2000) copied!
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹3,000',
    );
    expect(findByTestID(root, 'donor-input-1').props.value).toBe('1000');

    // Modify January and copy forward again -> February already has data so warning appears
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'month-tab-0').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'donor-input-1').props.onChangeText('5000');
    });
    await flushPromises();

    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'copy-forward-btn').props.onPress();
    });
    const dialogText = getTextContent(findByTestID(root, 'confirm-dialog'));
    expect(dialogText).toContain('WARNING: February');
    await ReactTestRenderer.act(async () => {
      await findByTestID(root, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹7,000',
    );

    // New Blank Sheet on February clears ONLY February, leaving January untouched
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'new-blank-sheet-btn').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await findByTestID(root, 'confirm-dialog-confirm').props.onPress();
    });
    await flushPromises();
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe('₹0');

    // Switch back to January -> still ₹7,000!
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'month-tab-0').props.onPress();
    });
    expect(getTextContent(findByTestID(root, 'total-amount-text'))).toBe(
      '₹7,000',
    );

    // Switch to December -> Copy Forward must be disabled / rejected
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'month-tab-11').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(root, 'copy-forward-btn').props.onPress();
    });
    expect(queryByTestID(root, 'confirm-dialog')).toBeNull();
    expect(getTextContent(findByTestID(root, 'status-banner'))).toContain(
      'not allowed from December',
    );
  });

  test('11-12. Persists across app restart and restores from backup cleanly', async () => {
    // First app session: enter data in Register 7, March
    let renderer1!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer1 = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();

    await ReactTestRenderer.act(async () => {
      findByTestID(renderer1.root, 'register-card-7').props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(renderer1.root, 'month-tab-2').props.onPress(); // March
    });
    await ReactTestRenderer.act(async () => {
      findByTestID(renderer1.root, 'donor-input-5').props.onChangeText('25000');
    });
    await flushPromises();
    await ReactTestRenderer.act(async () => {
      renderer1.unmount();
    });

    // Second app session (re-opened without resetting adapter) -> data still present!
    let renderer2!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer2 = ReactTestRenderer.create(<App skipSplashDelayForTest />);
    });
    await flushPromises();

    expect(
      getTextContent(findByTestID(renderer2.root, 'dashboard-grand-total')),
    ).toBe('₹25,000');

    // Create backup snapshot, clear database, restore from backup
    const currentDb = await StorageService.loadAllData();
    const backupJson = JSON.stringify(buildBackupPayload(currentDb));
    await StorageService.clearMonthSheet(7, 2);
    const wipedDb = await StorageService.loadAllData();
    expect(wipedDb[7][2][4]).toBeNull();

    const parsed = validateAndParseBackupJson(backupJson);
    await StorageService.restoreFullDatabase(parsed.registers);
    const restoredDb = await StorageService.loadAllData();
    expect(restoredDb[7][2][4]).toBe(25000);
  });
});
