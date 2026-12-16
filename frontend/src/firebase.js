import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAVDwfRXJ8W3Go8UfMg7sfH036oLpIvrnM',
  authDomain: 'mealmind-ai-3d89e.firebaseapp.com',
  projectId: 'mealmind-ai-3d89e',
  storageBucket: 'mealmind-ai-3d89e.firebasestorage.app',
  messagingSenderId: '498083998601',
  appId: '1:498083998601:web:1dde0222bfeec00501cf58',
  measurementId: 'G-03JJL2HW5F',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(firebaseApp);

export let analytics = null;
isSupported()
  .then((supported) => {
    if (supported) {
      analytics = getAnalytics(firebaseApp);
    }
  })
  .catch(() => {});
