const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const path = require('path');

// The translations are shared with the websites. Everything else comes from this folder.
module.exports = mergeConfig(getDefaultConfig(__dirname), {
  watchFolders: [path.resolve(__dirname, '../shared')],
  resolver: { nodeModulesPaths: [path.resolve(__dirname, 'node_modules')], disableHierarchicalLookup: true },
});
