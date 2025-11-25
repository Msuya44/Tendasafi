'use client';

import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '@/lib/contract';
import { uploadBidProposal } from '@/lib/firebase';
import FileUpload from '@/components/FileUpload';
import { set } from 'mongoose';

export default function VendorDashboard() {
  const [account, setAccount] = useState('');
  const [isRegistered, setIsRegistered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tenders, setTenders] = useState([]);
  const [myBids, setMyBids] = useState([]);
  const [selectedTender, setSelectedTender] = useState(null);
  const [showBidForm, setShowBidForm] = useState(false);
  
  // Bid form state
  const [bidData, setBidData] = useState({
    amount: '',
    proposalHash: ''
  });
  const [uploadedProposal, setUploadedProposal] = useState(null);
  const [uploadProgress, setUploadProgress] = useState('');

  // --- LOGIC SECTION (Unchanged) ---
  const connectWallet = async () => {
    try {
      if (!window.ethereum) {
        alert('Please install MetaMask!');
        return;
      }
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      setAccount(accounts[0]);
      await checkVendorStatus(accounts[0]);
    } catch (error) {
      console.error('Error connecting wallet:', error);
      alert('Failed to connect wallet');
    }
  };

  const checkVendorStatus = async (address) => {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const registered = await contract.isVendorRegistered(address);
      setIsRegistered(registered);
    } catch (error) {
      console.error('Error checking vendor status:', error);
    }
  };

  const handleLogout = () => {
    setAccount('');
    setIsRegistered(false);
    setMyBids([]);
    setTenders([]);
  }

  const registerVendor = async () => {
    setLoading(true);
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.registerVendor();
      await tx.wait();
      alert('Successfully registered as vendor!');
      setIsRegistered(true);
      await loadTenders();
    } catch (error) {
      console.error('Error registering vendor:', error);
      alert('Failed to register: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const loadTenders = async () => {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const tenderCount = await contract.tenderCount();
      const tendersData = [];

      for (let i = 1; i <= Number(tenderCount); i++) {
        const tender = await contract.getTender(i);
        const bidCount = await contract.getBidCount(i);
        const hasSubmitted = await contract.hasVendorSubmittedBid(i, account);
        const deadlineTimestamp = Number(tender.deadline);
        const isPastDeadline = Date.now() > deadlineTimestamp * 1000;
        
        tendersData.push({
          id: i,
          title: tender.title,
          description: tender.description,
          budget: ethers.formatEther(tender.budget),
          deadline: new Date(deadlineTimestamp * 1000).toLocaleString(),
          deadlineTimestamp: deadlineTimestamp,
          isActive: tender.isActive,
          bidCount: Number(bidCount),
          hasSubmitted: hasSubmitted,
          documentsHash: tender.documentsHash,
          isPastDeadline: isPastDeadline,
          winnerAnnounced: tender.winnerAnnounced,
          winner: tender.winner,
          isWinner: tender.winner.toLowerCase() === account.toLowerCase()
        });
      }

      tendersData.sort((a, b) => {
        if (!a.isPastDeadline && b.isPastDeadline) return -1;
        if (a.isPastDeadline && !b.isPastDeadline) return 1;
        return b.deadlineTimestamp - a.deadlineTimestamp;
      });

      setTenders(tendersData);
      await loadMyBids();
    } catch (error) {
      console.error('Error loading tenders:', error);
    }
  };

  const loadMyBids = async () => {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const tenderCount = await contract.tenderCount();
      const bidsData = [];

      for (let i = 1; i <= Number(tenderCount); i++) {
        try {
          const hasSubmitted = await contract.hasVendorSubmittedBid(i, account);
          if (hasSubmitted) {
            const bid = await contract.getVendorBid(i, account);
            const tender = await contract.getTender(i);
            bidsData.push({
              tenderId: i,
              tenderTitle: tender.title,
              amount: ethers.formatEther(bid.amount),
              submittedAt: new Date(Number(bid.submittedAt) * 1000).toLocaleString(),
              proposalHash: bid.proposalHash,
              winnerAnnounced: tender.winnerAnnounced,
              isWinner: tender.winner.toLowerCase() === account.toLowerCase()
            });
          }
        } catch (error) { continue; }
      }
      setMyBids(bidsData);
    } catch (error) {
      console.error('Error loading bids:', error);
    }
  };

  const submitBid = async (e) => {
    e.preventDefault();
    if (!selectedTender) return;
    setLoading(true);
    setUploadProgress('');

    try {
      let proposalHash = bidData.proposalHash || 'no-proposal';
      if (uploadedProposal) {
        setUploadProgress('Encrypting & Uploading...');
        const uploadResult = await uploadBidProposal(selectedTender.id, account, uploadedProposal);
        if (uploadResult.success) {
          proposalHash = uploadResult.url;
          setUploadProgress('Upload complete.');
        } else {
          throw new Error('Failed to upload proposal: ' + uploadResult.error);
        }
      }

      setUploadProgress('Signing Transaction...');
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const amountWei = ethers.parseEther(bidData.amount);
      
      const tx = await contract.submitBid(selectedTender.id, amountWei, proposalHash);
      await tx.wait();
      
      alert('Bid submitted successfully!');
      setShowBidForm(false);
      setSelectedTender(null);
      setBidData({ amount: '', proposalHash: '' });
      setUploadedProposal(null);
      setUploadProgress('');
      await loadTenders();
    } catch (error) {
      console.error('Error submitting bid:', error);
      alert('Failed: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const openBidForm = (tender) => {
    setSelectedTender(tender);
    setShowBidForm(true);
    setBidData({ amount: '', proposalHash: '' });
    setUploadedProposal(null);
    setUploadProgress('');
  };

  useEffect(() => {
    if (account && isRegistered) {
      loadTenders();
    }
  }, [account, isRegistered]);

  // --- NEW UI RENDER SECTION ---

  // 1. Not Connected State
  if (!account) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-[600px] h-[600px] bg-emerald-600/10 rounded-full blur-[120px]" />
        <div className="max-w-md w-full bg-slate-900/50 backdrop-blur-xl border border-white/10 p-8 rounded-2xl shadow-2xl text-center z-10">
          <div className="w-20 h-20 bg-emerald-500/10 rounded-full flex items-center justify-center mx-auto mb-6 shadow-[0_0_30px_rgba(16,185,129,0.2)]">
            <svg className="w-10 h-10 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold text-white mb-2">Vendor Portal</h1>
          <p className="text-slate-400 mb-8">Securely connect your wallet to browse opportunities and submit encrypted bids.</p>
          <button onClick={connectWallet} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 px-6 rounded-xl transition-all shadow-lg shadow-emerald-500/25">
            Connect Wallet
          </button>
        </div>
      </div>
    );
  }

  // 2. Not Registered State
  if (!isRegistered) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative">
         <div className="absolute bottom-0 right-0 w-[600px] h-[600px] bg-yellow-600/10 rounded-full blur-[120px]" />
        <div className="max-w-md w-full bg-slate-900/80 backdrop-blur-xl border border-yellow-500/30 p-8 rounded-2xl shadow-2xl text-center z-10">
          <div className="w-16 h-16 bg-yellow-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-8 h-8 text-yellow-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white mb-4">Registration Required</h1>
          <p className="text-slate-400 mb-6">Your wallet <span className="text-slate-300 font-mono text-xs bg-slate-800 px-2 py-1 rounded">{account.substring(0,8)}...</span> is not yet registered in the smart contract.</p>
          <button onClick={registerVendor} disabled={loading}
            className="w-full bg-yellow-600 hover:bg-yellow-500 text-white font-bold py-3 px-6 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed">
            {loading ? 'Confirming on Blockchain...' : 'Register as Vendor (Gas Only)'}
          </button>
          <button onClick={handleLogout} className="mt-4 text-slate-500 hover:text-white text-sm">
             Cancel & Disconnect
          </button>
        </div>
      </div>
    );
  }

  // 3. Main Dashboard State
  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8">
      {/* Background Ambience */}
      <div className="fixed inset-0 overflow-hidden -z-10 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] bg-emerald-600/10 rounded-full blur-[100px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-[100px]" />
      </div>

      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-end mb-10 pb-6 border-b border-white/5">
          <div>
            <h1 className="text-3xl font-bold text-white">Vendor Portal</h1>
            <p className="text-slate-400 mt-2 text-sm flex items-center gap-2">
              <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"/>
              Connected as {account.substring(0,6)}...{account.substring(account.length-4)}
            </p>
          </div>
          <div className="flex gap-4 mt-4 md:mt-0">
             <div className="text-right px-4 py-2 bg-slate-900 border border-white/5 rounded-lg">
                <p className="text-xs text-slate-500 uppercase">My Active Bids</p>
                <p className="text-2xl font-bold text-emerald-400">{myBids.length}</p>
             </div>
             <div className="text-right px-4 py-2 bg-slate-900 border border-white/5 rounded-lg">
                <p className="text-xs text-slate-500 uppercase">Open Markets</p>
                <p className="text-2xl font-bold text-blue-400">{tenders.filter(t => !t.isPastDeadline).length}</p>
             </div>
             <button 
                onClick={handleLogout}
                className="group flex items-center justify-center w-12 h-12 rounded-xl bg-slate-800 hover:bg-red-900/20 border border-slate-700 hover:border-red-500/50 transition-all"
                title="Log Out"
             >
                <svg className="w-6 h-6 text-slate-400 group-hover:text-red-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
             </button>
          </div>
        </div>

        {/* My Bids Section (Horizontal Scroll if many, or grid) */}
        {myBids.length > 0 && (
          <div className="mb-12">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
               <svg className="w-5 h-5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
               My Submitted Bids
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myBids.map((bid, index) => (
                <div key={index} className={`relative p-5 rounded-xl border ${bid.isWinner ? 'bg-emerald-900/20 border-emerald-500/50' : 'bg-slate-900 border-white/5'} transition-all`}>
                  {bid.isWinner && <div className="absolute -top-3 -right-3 bg-emerald-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg">WON</div>}
                  <h3 className="font-bold text-slate-200 mb-1 truncate">{bid.tenderTitle}</h3>
                  <div className="flex justify-between items-end mt-4">
                     <div>
                        <p className="text-xs text-slate-500 uppercase">Bid Amount</p>
                        <p className="text-lg font-mono text-white">{bid.amount} ETH</p>
                     </div>
                     <div className="text-right">
                        <p className="text-xs text-slate-500">{bid.submittedAt.split(',')[0]}</p>
                        <span className={`text-xs font-bold ${bid.winnerAnnounced ? (bid.isWinner ? 'text-emerald-400' : 'text-slate-500') : 'text-blue-400'}`}>
                           {bid.winnerAnnounced ? (bid.isWinner ? 'Accepted' : 'Not Selected') : 'Pending'}
                        </span>
                     </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* All Tenders Grid */}
        <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
            <svg className="w-5 h-5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
            Market Opportunities
        </h2>
        
        {tenders.length === 0 ? (
           <div className="text-center py-20 bg-slate-900/30 rounded-3xl border border-dashed border-slate-800">
             <p className="text-slate-500">No active tenders found on the blockchain.</p>
           </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tenders.map((tender) => (
              <div key={tender.id} className={`group flex flex-col h-full bg-slate-900 border rounded-2xl p-6 transition-all duration-300 hover:shadow-2xl hover:translate-y-[-4px] ${tender.isPastDeadline ? 'border-slate-800 opacity-75 grayscale-[0.5]' : 'border-white/5 hover:border-emerald-500/30 hover:shadow-emerald-900/20'}`}>
                
                {/* Card Header */}
                <div className="flex justify-between items-start mb-4">
                  <div className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide border ${
                    tender.hasSubmitted ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
                    tender.isPastDeadline ? 'bg-slate-800 text-slate-500 border-slate-700' : 
                    'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 animate-pulse'
                  }`}>
                    {tender.hasSubmitted ? 'Bid Sent' : tender.isPastDeadline ? 'Closed' : 'Accepting Bids'}
                  </div>
                  <span className="text-slate-600 text-xs font-mono">#{tender.id}</span>
                </div>

                {/* Card Body */}
                <h3 className="text-lg font-bold text-white mb-2 line-clamp-2">{tender.title}</h3>
                <p className="text-slate-400 text-sm mb-6 line-clamp-3 flex-grow">{tender.description}</p>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-3 mb-6 p-3 bg-slate-950 rounded-lg border border-white/5">
                   <div>
                      <p className="text-slate-500 text-xs">Budget</p>
                      <p className="text-white font-mono font-medium">{tender.budget} ETH</p>
                   </div>
                   <div className="text-right">
                      <p className="text-slate-500 text-xs">Competitors</p>
                      <p className="text-white font-mono font-medium">{tender.bidCount}</p>
                   </div>
                   <div className="col-span-2 pt-2 border-t border-white/5 flex justify-between items-center">
                      <p className="text-slate-500 text-xs">Deadline</p>
                      <p className={`text-xs font-medium ${tender.isPastDeadline ? 'text-red-400' : 'text-emerald-400'}`}>
                        {tender.deadline}
                      </p>
                   </div>
                </div>

                {/* Actions */}
                <div className="space-y-3 mt-auto">
                   {tender.documentsHash && tender.documentsHash !== 'no-document' && (
                      <a href={tender.documentsHash} target="_blank" rel="noopener noreferrer" 
                         className="flex items-center justify-center gap-2 w-full text-center text-xs text-slate-400 hover:text-white transition-colors py-2">
                         <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                         View Requirements
                      </a>
                   )}

                   {tender.hasSubmitted ? (
                      <button disabled className="w-full bg-slate-800 text-slate-400 font-medium py-3 rounded-xl cursor-default border border-slate-700">
                         Bid Submitted
                      </button>
                   ) : tender.isPastDeadline ? (
                      <button disabled className="w-full bg-slate-800/50 text-slate-600 font-medium py-3 rounded-xl cursor-not-allowed">
                         Bidding Closed
                      </button>
                   ) : (
                      <button onClick={() => openBidForm(tender)} 
                         className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-emerald-900/20 hover:scale-[1.02]">
                         Submit Proposal
                      </button>
                   )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Bid Form Modal */}
        {showBidForm && selectedTender && (
          <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center z-50 p-4">
             <div className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
                <div className="p-6 border-b border-white/10 flex justify-between items-center bg-slate-900 sticky top-0 z-10">
                   <h2 className="text-xl font-bold text-white">Submit Proposal</h2>
                   <button onClick={() => setShowBidForm(false)} className="text-slate-400 hover:text-white transition">
                      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                   </button>
                </div>
                
                <div className="p-6 space-y-6">
                   <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
                      <p className="text-blue-400 text-xs font-bold uppercase mb-1">Target Tender</p>
                      <p className="text-white font-bold text-sm line-clamp-1">{selectedTender.title}</p>
                      <div className="flex gap-4 mt-2 text-xs text-slate-300">
                         <span>Max Budget: {selectedTender.budget} ETH</span>
                      </div>
                   </div>

                   <form onSubmit={submitBid} className="space-y-4">
                      <div>
                         <label className="block text-sm font-medium text-slate-400 mb-2">Bid Amount (ETH)</label>
                         <input type="number" step="0.001" required max={selectedTender.budget}
                            value={bidData.amount} onChange={(e) => setBidData({ ...bidData, amount: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-emerald-500 focus:border-transparent outline-none transition"
                            placeholder="0.0" />
                      </div>

                      <div>
                         <label className="block text-sm font-medium text-slate-400 mb-2">Proposal Document</label>
                         <div className="bg-slate-950 border border-dashed border-slate-700 rounded-xl p-4">
                            <FileUpload onFileSelect={setUploadedProposal} accept=".pdf,.doc,.docx" maxSize={10} />
                         </div>
                         <div className="mt-2 relative">
                             <div className="absolute inset-0 flex items-center">
                                 <div className="w-full border-t border-slate-800"></div>
                             </div>
                             <div className="relative flex justify-center text-xs">
                                 <span className="px-2 bg-slate-900 text-slate-500">Or manually enter hash</span>
                             </div>
                         </div>
                         <input type="text" 
                            value={bidData.proposalHash} onChange={(e) => setBidData({ ...bidData, proposalHash: e.target.value })}
                            className="mt-2 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-300 focus:border-emerald-500 outline-none"
                            placeholder="IPFS Hash (Optional)" />
                      </div>

                      {uploadProgress && (
                         <div className="flex items-center gap-3 text-emerald-400 bg-emerald-500/10 p-3 rounded-lg text-sm">
                            <div className="w-3 h-3 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin"></div>
                            {uploadProgress}
                         </div>
                      )}

                      <div className="grid grid-cols-2 gap-4 pt-2">
                         <button type="button" onClick={() => setShowBidForm(false)}
                            className="py-3 rounded-xl border border-white/10 text-slate-300 hover:bg-white/5 transition font-medium">
                            Cancel
                         </button>
                         <button type="submit" disabled={loading}
                            className="py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition shadow-lg shadow-emerald-900/20 disabled:opacity-50">
                            {loading ? 'Processing...' : 'Place Bid'}
                         </button>
                      </div>
                   </form>
                </div>
             </div>
          </div>
        )}
      </div>
    </div>
  );
}