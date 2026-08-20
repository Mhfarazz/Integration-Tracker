import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

// 1. Go to https://console.firebase.google.com, create a project (free).
// 2. Build > Firestore Database > Create database (start in production mode).
// 3. Build > Authentication > Sign-in method > enable "Google" AND "Email/Password".
// 4. Project settings (gear icon) > General > "Your apps" > add a Web app.
//    Copy the config object it gives you and paste the values below.
const firebaseConfig = {
  apiKey: 'AIzaSyCPYno2NiacZDpaWsYosXcwFRerMf91790',
  authDomain: 'integration-tracker-3a463.firebaseapp.com',
  projectId: 'integration-tracker-3a463',
  storageBucket: 'integration-tracker-3a463.firebasestorage.app',
  messagingSenderId: '245159897087',
  appId: '1:245159897087:web:4cb99bf724d17029ebe9ca',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
