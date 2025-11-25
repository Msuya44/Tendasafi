'use client';

import { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '@/lib/contract';
import { uploadTenderDocument } from '@/lib/firebase';
import FileUpload from '@/components/FileUpload';

export default function AdminDashboard() {
  const [account, setAccount] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tenders, setTenders] = useState([]);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showBidsModal, setShowBidsModal] = useState(false);
  const [selectedTender, setSelectedTender] = useState(null);
  const [tenderBids, setTenderBids] = useState([]);
  
  // Form state
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    budget: '',
    deadline: '',
    documentsHash: ''
  });
  const [uploadedFile, setUploadedFile] = useState(null);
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
      await checkAdminStatus(accounts[0]);
    } catch (error) {
      console.error('Error connecting wallet:', error);
      alert('Failed to connect wallet');
    }
  };

  const checkAdminStatus = async (address) => {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const admin = await contract.isAdmin(address);
      setIsAdmin(admin);
      if (!admin) alert('You are not authorized as an admin!');
    } catch (error) {
      console.error('Error checking admin status:', error);
    }
  };

  const handleLogout = () => {
    setAccount('');
    setIsAdmin(false);
    console.log('Logged out, redirecting ...');
  }

  const loadTenders = async () => {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const tenderCount = await contract.tenderCount();
      const tendersData = [];

      for (let i = 1; i <= Number(tenderCount); i++) {
        const tender = await contract.getTender(i);
        const bidCount = await contract.getBidCount(i);
        tendersData.push({
          id: Number(tender.id),
          title: tender.title,
          description: tender.description,
          budget: ethers.formatEther(tender.budget),
          deadline: new Date(Number(tender.deadline) * 1000).toLocaleString(),
          deadlineTimestamp: Number(tender.deadline),
          isActive: tender.isActive,
          winnerAnnounced: tender.winnerAnnounced,
          winner: tender.winner,
          bidCount: Number(bidCount),
          documentsHash: tender.documentsHash
        });
      }
      setTenders(tendersData);
    } catch (error) {
      console.error('Error loading tenders:', error);
    }
  };

  const createTender = async (e) => {
    e.preventDefault();
    setLoading(true);
    setUploadProgress('');

    try {
      let documentHash = formData.documentsHash || 'no-document';
      if (uploadedFile) {
        setUploadProgress('Uploading to secure storage...');
        const tempId = Date.now();
        const uploadResult = await uploadTenderDocument(tempId, uploadedFile);
        if (uploadResult.success) {
          documentHash = uploadResult.url;
          setUploadProgress('Document uploaded.');
        } else {
          throw new Error('Failed to upload document: ' + uploadResult.error);
        }
      }

      setUploadProgress('Confirming on Blockchain...');
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const deadlineTimestamp = Math.floor(new Date(formData.deadline).getTime() / 1000);
      const budgetWei = ethers.parseEther(formData.budget);

      const tx = await contract.createTender(
        formData.title,
        formData.description,
        documentHash,
        deadlineTimestamp,
        budgetWei
      );
      await tx.wait();
      
      alert('Tender created successfully!');
      setShowCreateForm(false);
      setFormData({ title: '', description: '', budget: '', deadline: '', documentsHash: '' });
      setUploadedFile(null);
      setUploadProgress('');
      await loadTenders();
    } catch (error) {
      console.error('Error creating tender:', error);
      alert('Failed: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const viewBids = async (tender) => {
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
      const bids = await contract.getTenderBids(tender.id);
      
      const bidsData = bids.map(bid => ({
        vendor: bid.vendor,
        amount: ethers.formatEther(bid.amount),
        amountRaw: bid.amount,
        proposalHash: bid.proposalHash,
        submittedAt: new Date(Number(bid.submittedAt) * 1000).toLocaleString(),
        submittedAtRaw: Number(bid.submittedAt)
      }));

      bidsData.sort((a, b) => Number(a.amountRaw) - Number(b.amountRaw));
      setTenderBids(bidsData);
      setSelectedTender(tender);
      setShowBidsModal(true);
    } catch (error) {
      console.error('Error viewing bids:', error);
      alert('Failed to load bids');
    }
  };

  const announceWinner = async (winnerAddress) => {
    if (!selectedTender) return;
    const confirmed = confirm(`Confirm winner: ${winnerAddress}? This cannot be undone.`);
    if (!confirmed) return;

    setLoading(true);
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.announceWinner(selectedTender.id, winnerAddress);
      await tx.wait();
      alert('Winner announced on blockchain!');
      setShowBidsModal(false);
      setSelectedTender(null);
      setTenderBids([]);
      await loadTenders();
    } catch (error) {
      alert('Error: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (account && isAdmin) {
      loadTenders();
    }
  }, [account, isAdmin]);

  // --- UI RENDER SECTION ---

  if (!account || !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
         <div className="absolute top-[-10%] right-[-5%] w-[500px] h-[500px] bg-blue-600/20 rounded-full blur-[100px]" />
        <div className="max-w-md w-full bg-slate-900/50 backdrop-blur-xl border border-white/10 p-8 rounded-2xl shadow-2xl text-center">
          <div className="w-16 h-16 bg-blue-500/10 rounded-xl flex items-center justify-center mx-auto mb-6">
            <svg className="w-8 h-8 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Admin Access Required</h1>
          <p className="text-slate-400 mb-8">Connect a wallet with administrator privileges to manage tenders.</p>
          
          {!account ? (
            <button onClick={connectWallet} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-xl transition-all shadow-lg shadow-blue-500/25">
              Connect Wallet
            </button>
          ) : (
             <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
                <p className="text-red-400 text-sm">Wallet connected but not Admin.</p>
                <p className="text-xs text-slate-500 mt-1 font-mono">{account}</p>
             </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8">
      {/* Ambient Background */}
      <div className="fixed top-0 left-0 w-full h-full overflow-hidden -z-10 pointer-events-none">
        <div className="absolute top-0 left-0 w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-purple-600/10 rounded-full blur-[120px]" />
      </div>

      <div className="max-w-7xl mx-auto">
        {/* Top Navbar */}
        <div className="flex flex-col md:flex-row justify-between items-center mb-10 gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white">Admin Dashboard</h1>
            <p className="text-slate-400 mt-1 flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"/>
              System Online
            </p>
          </div>
          <div className="flex items-center gap-4">
             <div className="hidden md:block text-right">
                <p className="text-xs text-slate-500 uppercase tracking-wider">Connected Admin</p>
                <p className="text-sm font-mono text-blue-400">{account.substring(0, 6)}...{account.substring(account.length - 4)}</p>
             </div>
             <button 
                onClick={() => setShowCreateForm(!showCreateForm)}
                className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white px-6 py-3 rounded-xl font-medium shadow-lg shadow-blue-500/20 transition-all flex items-center gap-2"
             >
                {showCreateForm ? (
                    <><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg> Close Form</>
                ) : (
                    <><svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg> Create Tender</>
                )}
             </button>
               {/* LOGOUT BUTTON */}
             <button 
                onClick={handleLogout}
                className="bg-slate-800 hover:bg-red-900/30 text-slate-300 hover:text-red-400 border border-slate-700 hover:border-red-500/50 p-3 rounded-xl transition-all shadow-lg group relative"
                title="Log Out"
             >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                {/* Tooltip */}
                <span className="absolute -bottom-10 right-0 w-max opacity-0 group-hover:opacity-100 transition-opacity text-xs bg-slate-800 text-slate-200 px-2 py-1 rounded border border-white/10 pointer-events-none">
                  Log Out
                </span>
             </button>
          </div>
        </div>


        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-slate-900/50 border border-white/5 p-6 rounded-2xl backdrop-blur-sm">
                <p className="text-slate-400 text-sm">Total Tenders</p>
                <p className="text-3xl font-bold text-white mt-1">{tenders.length}</p>
            </div>
            <div className="bg-slate-900/50 border border-white/5 p-6 rounded-2xl backdrop-blur-sm">
                <p className="text-slate-400 text-sm">Active Bidding</p>
                <p className="text-3xl font-bold text-emerald-400 mt-1">{tenders.filter(t => t.isActive && !t.winnerAnnounced).length}</p>
            </div>
            <div className="bg-slate-900/50 border border-white/5 p-6 rounded-2xl backdrop-blur-sm">
                <p className="text-slate-400 text-sm">Completed</p>
                <p className="text-3xl font-bold text-blue-400 mt-1">{tenders.filter(t => t.winnerAnnounced).length}</p>
            </div>
        </div>

        {/* Create Form Section */}
        {showCreateForm && (
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 md:p-8 mb-10 shadow-xl animate-in fade-in slide-in-from-top-4">
            <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                <span className="p-2 bg-blue-500/10 rounded-lg text-blue-400">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </span>
                New Tender Details
            </h2>
            <form onSubmit={createTender} className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                 <div>
                    <label className="block text-sm font-medium text-slate-400 mb-2">Tender Title</label>
                    <input type="text" required value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition" placeholder="e.g. Government Infrastructure Upgrade" />
                 </div>
                 <div>
                    <label className="block text-sm font-medium text-slate-400 mb-2">Budget (ETH)</label>
                    <input type="number" step="0.001" required value={formData.budget} onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition" placeholder="0.0" />
                 </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-400 mb-2">Description</label>
                <textarea required rows={4} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition" placeholder="Detailed requirements..." />
              </div>
              <div className="grid md:grid-cols-2 gap-6">
                <div>
                   <label className="block text-sm font-medium text-slate-400 mb-2">Deadline</label>
                   <input type="datetime-local" required value={formData.deadline} onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                       className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition [color-scheme:dark]" />
                </div>
                <div>
                    <label className="block text-sm font-medium text-slate-400 mb-2">Document Hash (Optional)</label>
                    <input type="text" value={formData.documentsHash} onChange={(e) => setFormData({ ...formData, documentsHash: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition" placeholder="IPFS/Firebase Link manually" />
                </div>
              </div>
              
              <div className="bg-slate-950/50 p-4 rounded-xl border border-dashed border-slate-700">
                 <label className="block text-sm font-medium text-slate-400 mb-2">Or Upload Document</label>
                 <FileUpload onFileSelect={setUploadedFile} accept=".pdf,.doc,.docx,.xlsx,.xls" maxSize={10} />
              </div>

              {uploadProgress && (
                <div className="flex items-center gap-3 text-blue-400 bg-blue-500/10 p-4 rounded-xl">
                    <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin"></div>
                    {uploadProgress}
                </div>
              )}

              <button type="submit" disabled={loading}
                className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl transition-all shadow-lg shadow-blue-500/20">
                {loading ? 'Processing Transaction...' : 'Mint Tender on Blockchain'}
              </button>
            </form>
          </div>
        )}

        {/* Tenders Cards Grid */}
        <h2 className="text-2xl font-bold text-white mb-6">Recent Tenders</h2>
        {tenders.length === 0 ? (
           <div className="text-center py-20 bg-slate-900/30 rounded-3xl border border-dashed border-slate-800">
             <p className="text-slate-500">No tenders found on the blockchain yet.</p>
           </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tenders.map((tender) => (
              <div key={tender.id} className="group bg-slate-900 border border-white/5 hover:border-blue-500/30 rounded-2xl p-6 transition-all hover:shadow-2xl hover:shadow-blue-900/20 flex flex-col h-full">
                
                {/* Card Header */}
                <div className="flex justify-between items-start mb-4">
                   <div className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide 
                      ${tender.winnerAnnounced ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                      : tender.isActive ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' 
                      : 'bg-slate-700 text-slate-400'}`}>
                      {tender.winnerAnnounced ? 'Winner Selected' : tender.isActive ? 'Active Bidding' : 'Closed'}
                   </div>
                   <span className="text-slate-500 text-xs">ID #{tender.id}</span>
                </div>

                {/* Card Content */}
                <h3 className="text-xl font-bold text-white mb-2 line-clamp-2 group-hover:text-blue-400 transition-colors">{tender.title}</h3>
                <p className="text-slate-400 text-sm mb-6 line-clamp-3 flex-grow">{tender.description}</p>

                {/* Stats Row */}
                <div className="grid grid-cols-2 gap-4 mb-6 p-4 bg-slate-950 rounded-xl border border-white/5">
                   <div>
                      <p className="text-slate-500 text-xs mb-1">Budget</p>
                      <p className="text-white font-mono font-medium">{tender.budget} <span className="text-slate-500">ETH</span></p>
                   </div>
                   <div>
                      <p className="text-slate-500 text-xs mb-1">Bids Received</p>
                      <p className="text-white font-mono font-medium">{tender.bidCount}</p>
                   </div>
                </div>

                {/* Footer Actions */}
                <div className="mt-auto space-y-3">
                   {tender.documentsHash && tender.documentsHash !== 'no-document' && (
                      <a href={tender.documentsHash} target="_blank" rel="noopener noreferrer" 
                         className="block w-full text-center text-sm text-slate-400 hover:text-white transition-colors border border-white/5 hover:border-white/20 rounded-lg py-2">
                         Download Documents
                      </a>
                   )}
                   
                   {tender.winnerAnnounced ? (
                      <div className="p-3 bg-emerald-900/20 border border-emerald-500/20 rounded-xl text-center">
                         <p className="text-xs text-emerald-400 uppercase font-bold">Winner</p>
                         <p className="text-xs font-mono text-emerald-300 mt-1 truncate">{tender.winner}</p>
                      </div>
                   ) : (
                      <button onClick={() => viewBids(tender)} 
                         className="w-full bg-blue-600 hover:bg-blue-500 text-white font-medium py-3 rounded-xl transition-colors shadow-lg shadow-blue-900/20">
                         Manage Bids
                      </button>
                   )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bids Modal - Dark Theme */}
      {showBidsModal && selectedTender && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
           <div className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="p-6 border-b border-white/10 flex justify-between items-center bg-slate-900/50">
                 <div>
                    <h2 className="text-xl font-bold text-white">Bids for {selectedTender.title}</h2>
                    <p className="text-sm text-slate-400 mt-1">Select the best proposal before {selectedTender.deadline}</p>
                 </div>
                 <button onClick={() => { setShowBidsModal(false); setSelectedTender(null); }} className="p-2 hover:bg-white/10 rounded-lg transition">
                    <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                 </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                 {tenderBids.length === 0 ? (
                    <div className="text-center py-10 text-slate-500">No bids submitted yet.</div>
                 ) : (
                    tenderBids.map((bid, index) => (
                       <div key={index} className={`relative p-5 rounded-xl border transition-all ${index === 0 ? 'bg-emerald-900/10 border-emerald-500/50 shadow-lg shadow-emerald-900/20' : 'bg-slate-950 border-white/5 hover:border-blue-500/30'}`}>
                          {index === 0 && <div className="absolute -top-3 -right-3 bg-emerald-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg">Lowest Bid</div>}
                          
                          <div className="flex flex-col md:flex-row justify-between gap-4">
                             <div>
                                <p className="text-xs text-slate-500 uppercase mb-1">Vendor Address</p>
                                <p className="font-mono text-slate-300 text-sm break-all">{bid.vendor}</p>
                                <p className="text-xs text-slate-500 mt-2">Submitted: {bid.submittedAt}</p>
                             </div>
                             <div className="text-right">
                                <p className="text-2xl font-bold text-white">{bid.amount} <span className="text-sm text-slate-500">ETH</span></p>
                                {bid.proposalHash && bid.proposalHash !== 'ipfs://placeholder' && (
                                   <p className="text-xs text-blue-400 mt-1 truncate max-w-[200px]">{bid.proposalHash}</p>
                                )}
                             </div>
                          </div>

                          {!selectedTender.winnerAnnounced && (
                             <div className="mt-4 pt-4 border-t border-white/5">
                                <button onClick={() => announceWinner(bid.vendor)}
                                   disabled={loading || Date.now() < selectedTender.deadlineTimestamp * 1000}
                                   className="w-full py-2 rounded-lg bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-300 transition-all font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                                   {Date.now() < selectedTender.deadlineTimestamp * 1000 
                                      ? `Wait until deadline (${selectedTender.deadline})` 
                                      : 'Accept This Bid & Announce Winner'}
                                </button>
                             </div>
                          )}
                       </div>
                    ))
                 )}
              </div>
           </div>
        </div>
      )}
    </div>
  );
}