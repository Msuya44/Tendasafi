import { initializeApp } from 'firebase/app';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  // Your config here
};

const app = initializeApp(firebaseConfig);
const storage = getStorage(app);

console.log('✅ Firebase initialized successfully!');
console.log('Storage bucket:', storage.app.options.storageBucket);