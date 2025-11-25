import { initializeApp } from 'firebase/app';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCAx2KWxgLyrwdFEyt9TnJorsx0cDagCyM",
  authDomain: "tendasafi-b200b.firebaseapp.com",
  projectId: "tendasafi-b200b",
  storageBucket: "tendasafi-b200b.firebasestorage.app",
  messagingSenderId: "226237573710",
  appId: "1:226237573710:web:b3a0e315501071b264711f"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const storage = getStorage(app);

// Upload tender document
export const uploadTenderDocument = async (tenderId, file) => {
  try {
    const timestamp = Date.now();
    const fileName = `${timestamp}_${file.name}`;
    const storageRef = ref(storage, `tenders/${tenderId}/${fileName}`);
    
    const snapshot = await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(snapshot.ref);
    
    return {
      success: true,
      url: downloadURL,
      path: snapshot.ref.fullPath,
      fileName: fileName
    };
  } catch (error) {
    console.error('Error uploading tender document:', error);
    return {
      success: false,
      error: error.message
    };
  }
};

// Upload bid proposal
export const uploadBidProposal = async (tenderId, vendorAddress, file) => {
  try {
    const timestamp = Date.now();
    const fileName = `${timestamp}_${file.name}`;
    const storageRef = ref(storage, `bids/${tenderId}/${vendorAddress}/${fileName}`);
    
    const snapshot = await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(snapshot.ref);
    
    return {
      success: true,
      url: downloadURL,
      path: snapshot.ref.fullPath,
      fileName: fileName
    };
  } catch (error) {
    console.error('Error uploading bid proposal:', error);
    return {
      success: false,
      error: error.message
    };
  }
};

export { storage };