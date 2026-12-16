/* eslint-env jest */
/* global globalThis */
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('react-native-url-polyfill/auto', () => ({}));

jest.mock('react-native', () => {
  const React = require('react');
  const createComponent = name => {
    const Comp = ({ children, ...props }) =>
      React.createElement(name, props, children);
    Comp.displayName = name;
    return Comp;
  };

  const ScrollView = React.forwardRef(({ children, ...props }, ref) => {
    React.useImperativeHandle(ref, () => ({
      scrollTo: jest.fn(),
    }));
    return React.createElement('ScrollView', props, children);
  });

  return {
    View: createComponent('View'),
    Text: createComponent('Text'),
    Image: createComponent('Image'),
    TextInput: createComponent('TextInput'),
    TouchableOpacity: createComponent('TouchableOpacity'),
    ScrollView,
    Modal: ({ visible, children, ...props }) =>
      visible ? React.createElement('Modal', props, children) : null,
    ActivityIndicator: createComponent('ActivityIndicator'),
    StatusBar: createComponent('StatusBar'),
    KeyboardAvoidingView: createComponent('KeyboardAvoidingView'),
    StyleSheet: {
      create: styles => styles,
      flatten: style => style,
    },
    Platform: {
      OS: 'android',
      select: obj => obj.android ?? obj.default,
    },
    NativeModules: {},
    BackHandler: {
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    useWindowDimensions: () => ({ width: 412, height: 915 }),
  };
});
