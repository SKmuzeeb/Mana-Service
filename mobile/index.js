import { AppRegistry } from 'react-native';
import App from './src/app';
import { watch } from './src/lib/report';

watch();
AppRegistry.registerComponent('Homiwell', () => App);
