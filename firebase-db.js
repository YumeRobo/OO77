import { initializeApp } from 'firebase/app';
import { getFirestore, collection, addDoc, getDocs, query, orderBy, limit } from 'firebase/firestore';

const firebaseConfig = {
  projectId: "gen-lang-client-0979239162",
  appId: "1:984579036198:web:804dff74463564cdbf82e7",
  apiKey: "AIzaSyCYm3m2NXTvF2Lu6BVO8SYzL_6JOt4E-s8",
  authDomain: "gen-lang-client-0979239162.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-7f2c1dc9-5de0-4673-a65b-fd7ce72d739e",
  storageBucket: "gen-lang-client-0979239162.firebasestorage.app",
  messagingSenderId: "984579036198"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

/**
 * Global High Scores: Save new score
 */
export async function saveGlobalHighScore(name, score, level) {
  try {
    const today = new Date().toLocaleDateString('ja-JP');
    await addDoc(collection(db, 'highscores'), {
      name: name || '本気実話(YOU)',
      score: Number(score),
      level: Number(level),
      timestamp: Date.now(),
      date: today
    });
    console.log('Successfully saved high score to Firebase!');
    return true;
  } catch (error) {
    console.error('Failed to save score to Firebase:', error);
    return false;
  }
}

/**
 * Global High Scores: Fetch top 5 scores
 */
export async function getGlobalHighScores() {
  try {
    const q = query(
      collection(db, 'highscores'),
      orderBy('score', 'desc'),
      limit(5)
    );
    const querySnapshot = await getDocs(q);
    const scores = [];
    querySnapshot.forEach((doc) => {
      scores.push(doc.data());
    });
    return scores;
  } catch (error) {
    console.error('Failed to fetch high scores from Firebase:', error);
    return [];
  }
}
