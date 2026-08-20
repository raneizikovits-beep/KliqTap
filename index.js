<<<<<<< HEAD
// index.js
import 'react-native-gesture-handler'; // 👈 חובה להוסיף את השורה הזו ראשונה!
import { registerRootComponent } from 'expo';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
registerRootComponent(App);
=======
import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
>>>>>>> 15c77eca6f91e14e049ece9369d148edbd8ae0d2
