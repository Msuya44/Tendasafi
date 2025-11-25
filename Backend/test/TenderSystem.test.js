const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("TenderingSystem", function () {
  let tenderingSystem;
  let owner, admin, vendor1, vendor2, vendor3;
  
  beforeEach(async function () {
    // Get signers
    [owner, admin, vendor1, vendor2, vendor3] = await ethers.getSigners();
    
    // Deploy contract
    const TenderingSystem = await ethers.getContractFactory("TenderingSystem");
    tenderingSystem = await TenderingSystem.deploy();
    await tenderingSystem.waitForDeployment();
  });

  describe("Deployment", function () {
    it("Should set the right owner", async function () {
      expect(await tenderingSystem.owner()).to.equal(owner.address);
    });

    it("Should authorize owner as admin", async function () {
      expect(await tenderingSystem.isAdmin(owner.address)).to.be.true;
    });

    it("Should initialize counters to zero", async function () {
      expect(await tenderingSystem.tenderCount()).to.equal(0);
      expect(await tenderingSystem.bidCount()).to.equal(0);
    });
  });

  describe("Admin Management", function () {
    it("Should allow owner to authorize new admin", async function () {
      await tenderingSystem.authorizeAdmin(admin.address);
      expect(await tenderingSystem.isAdmin(admin.address)).to.be.true;
    });

    it("Should emit AdminAuthorized event", async function () {
      await expect(tenderingSystem.authorizeAdmin(admin.address))
        .to.emit(tenderingSystem, "AdminAuthorized")
        .withArgs(admin.address);
    });

    it("Should not allow non-owner to authorize admin", async function () {
      await expect(
        tenderingSystem.connect(vendor1).authorizeAdmin(admin.address)
      ).to.be.revertedWith("Only owner can perform this action");
    });

    it("Should not authorize same admin twice", async function () {
      await tenderingSystem.authorizeAdmin(admin.address);
      await expect(
        tenderingSystem.authorizeAdmin(admin.address)
      ).to.be.revertedWith("Admin already authorized");
    });

    it("Should allow owner to revoke admin", async function () {
      await tenderingSystem.authorizeAdmin(admin.address);
      await tenderingSystem.revokeAdmin(admin.address);
      expect(await tenderingSystem.isAdmin(admin.address)).to.be.false;
    });

    it("Should not allow revoking owner", async function () {
      await expect(
        tenderingSystem.revokeAdmin(owner.address)
      ).to.be.revertedWith("Cannot revoke owner");
    });
  });

  describe("Vendor Registration", function () {
    it("Should allow vendor to self-register", async function () {
      await tenderingSystem.connect(vendor1).registerVendor();
      expect(await tenderingSystem.isVendorRegistered(vendor1.address)).to.be.true;
    });

    it("Should emit VendorRegistered event", async function () {
      await expect(tenderingSystem.connect(vendor1).registerVendor())
        .to.emit(tenderingSystem, "VendorRegistered")
        .withArgs(vendor1.address);
    });

    it("Should not allow double registration", async function () {
      await tenderingSystem.connect(vendor1).registerVendor();
      await expect(
        tenderingSystem.connect(vendor1).registerVendor()
      ).to.be.revertedWith("Vendor already registered");
    });

    it("Should allow admin to register vendor", async function () {
      await tenderingSystem.registerVendorByAdmin(vendor1.address);
      expect(await tenderingSystem.isVendorRegistered(vendor1.address)).to.be.true;
    });
  });

  describe("Tender Creation", function () {
    beforeEach(async function () {
      await tenderingSystem.authorizeAdmin(admin.address);
    });

    it("Should allow admin to create tender", async function () {
      const deadline = (await time.latest()) + 86400; // 1 day from now
      const budget = ethers.parseEther("10");

      await expect(
        tenderingSystem.connect(admin).createTender(
          "IT Services",
          "Website development project",
          "ipfs://QmHash123",
          deadline,
          budget
        )
      ).to.emit(tenderingSystem, "TenderCreated");

      expect(await tenderingSystem.tenderCount()).to.equal(1);
    });

    it("Should create tender with correct details", async function () {
      const deadline = (await time.latest()) + 86400;
      const budget = ethers.parseEther("10");

      await tenderingSystem.connect(admin).createTender(
        "IT Services",
        "Website development",
        "ipfs://QmHash123",
        deadline,
        budget
      );

      const tender = await tenderingSystem.getTender(1);
      expect(tender.title).to.equal("IT Services");
      expect(tender.description).to.equal("Website development");
      expect(tender.budget).to.equal(budget);
      expect(tender.isActive).to.be.true;
      expect(tender.winnerAnnounced).to.be.false;
    });

    it("Should not allow non-admin to create tender", async function () {
      const deadline = (await time.latest()) + 86400;
      await expect(
        tenderingSystem.connect(vendor1).createTender(
          "Test",
          "Description",
          "hash",
          deadline,
          ethers.parseEther("1")
        )
      ).to.be.revertedWith("Only authorized admins can perform this action");
    });

    it("Should not allow past deadline", async function () {
      const pastDeadline = (await time.latest()) - 1000;
      await expect(
        tenderingSystem.connect(admin).createTender(
          "Test",
          "Description",
          "hash",
          pastDeadline,
          ethers.parseEther("1")
        )
      ).to.be.revertedWith("Deadline must be in the future");
    });

    it("Should not allow zero budget", async function () {
      const deadline = (await time.latest()) + 86400;
      await expect(
        tenderingSystem.connect(admin).createTender(
          "Test",
          "Description",
          "hash",
          deadline,
          0
        )
      ).to.be.revertedWith("Budget must be greater than 0");
    });

    it("Should allow admin to deactivate tender", async function () {
      const deadline = (await time.latest()) + 86400;
      await tenderingSystem.connect(admin).createTender(
        "Test",
        "Description",
        "hash",
        deadline,
        ethers.parseEther("1")
      );

      await tenderingSystem.connect(admin).deactivateTender(1);
      const tender = await tenderingSystem.getTender(1);
      expect(tender.isActive).to.be.false;
    });
  });

  describe("Bid Submission", function () {
    let tenderId;
    let deadline;

    beforeEach(async function () {
      // Create a tender
      deadline = (await time.latest()) + 86400;
      await tenderingSystem.createTender(
        "IT Services",
        "Website development",
        "ipfs://QmHash123",
        deadline,
        ethers.parseEther("10")
      );
      tenderId = 1;

      // Register vendors
      await tenderingSystem.connect(vendor1).registerVendor();
      await tenderingSystem.connect(vendor2).registerVendor();
    });

    it("Should allow registered vendor to submit bid", async function () {
      await expect(
        tenderingSystem.connect(vendor1).submitBid(
          tenderId,
          ethers.parseEther("8"),
          "ipfs://QmProposal123"
        )
      ).to.emit(tenderingSystem, "BidSubmitted");

      expect(await tenderingSystem.getBidCount(tenderId)).to.equal(1);
    });

    it("Should not allow unregistered vendor to bid", async function () {
      await expect(
        tenderingSystem.connect(vendor3).submitBid(
          tenderId,
          ethers.parseEther("8"),
          "ipfs://QmProposal123"
        )
      ).to.be.revertedWith("Vendor not registered");
    });

    it("Should not allow bid exceeding budget", async function () {
      await expect(
        tenderingSystem.connect(vendor1).submitBid(
          tenderId,
          ethers.parseEther("15"),
          "ipfs://QmProposal123"
        )
      ).to.be.revertedWith("Bid exceeds tender budget");
    });

    it("Should not allow duplicate bids from same vendor", async function () {
      await tenderingSystem.connect(vendor1).submitBid(
        tenderId,
        ethers.parseEther("8"),
        "ipfs://QmProposal123"
      );

      await expect(
        tenderingSystem.connect(vendor1).submitBid(
          tenderId,
          ethers.parseEther("7"),
          "ipfs://QmProposal456"
        )
      ).to.be.revertedWith("Vendor has already submitted a bid");
    });

    it("Should not allow bids after deadline", async function () {
      // Fast forward past deadline
      await time.increaseTo(deadline + 1);

      await expect(
        tenderingSystem.connect(vendor1).submitBid(
          tenderId,
          ethers.parseEther("8"),
          "ipfs://QmProposal123"
        )
      ).to.be.revertedWith("Tender deadline has passed");
    });

    it("Should allow multiple vendors to bid", async function () {
      await tenderingSystem.connect(vendor1).submitBid(
        tenderId,
        ethers.parseEther("8"),
        "ipfs://QmProposal1"
      );

      await tenderingSystem.connect(vendor2).submitBid(
        tenderId,
        ethers.parseEther("7"),
        "ipfs://QmProposal2"
      );

      expect(await tenderingSystem.getBidCount(tenderId)).to.equal(2);
    });

    it("Should store bid details correctly", async function () {
      const bidAmount = ethers.parseEther("8");
      await tenderingSystem.connect(vendor1).submitBid(
        tenderId,
        bidAmount,
        "ipfs://QmProposal123"
      );

      const bid = await tenderingSystem.getVendorBid(tenderId, vendor1.address);
      expect(bid.vendor).to.equal(vendor1.address);
      expect(bid.amount).to.equal(bidAmount);
      expect(bid.proposalHash).to.equal("ipfs://QmProposal123");
      expect(bid.isValid).to.be.true;
    });
  });

  describe("Winner Announcement", function () {
    let tenderId;
    let deadline;

    beforeEach(async function () {
      // Create tender
      deadline = (await time.latest()) + 86400;
      await tenderingSystem.createTender(
        "IT Services",
        "Website development",
        "ipfs://QmHash123",
        deadline,
        ethers.parseEther("10")
      );
      tenderId = 1;

      // Register vendors and submit bids
      await tenderingSystem.connect(vendor1).registerVendor();
      await tenderingSystem.connect(vendor2).registerVendor();

      await tenderingSystem.connect(vendor1).submitBid(
        tenderId,
        ethers.parseEther("8"),
        "ipfs://QmProposal1"
      );

      await tenderingSystem.connect(vendor2).submitBid(
        tenderId,
        ethers.parseEther("7"),
        "ipfs://QmProposal2"
      );
    });

    it("Should not allow announcing winner before deadline", async function () {
      await expect(
        tenderingSystem.announceWinner(tenderId, vendor1.address)
      ).to.be.revertedWith("Tender deadline not reached");
    });

    it("Should allow admin to announce winner after deadline", async function () {
      await time.increaseTo(deadline + 1);

      await expect(
        tenderingSystem.announceWinner(tenderId, vendor1.address)
      ).to.emit(tenderingSystem, "WinnerAnnounced")
        .withArgs(tenderId, vendor1.address, ethers.parseEther("8"));
    });

    it("Should update tender with winner details", async function () {
      await time.increaseTo(deadline + 1);
      await tenderingSystem.announceWinner(tenderId, vendor1.address);

      const tender = await tenderingSystem.getTender(tenderId);
      expect(tender.winner).to.equal(vendor1.address);
      expect(tender.winnerAnnounced).to.be.true;
      expect(tender.isActive).to.be.false;
    });

    it("Should not allow announcing winner twice", async function () {
      await time.increaseTo(deadline + 1);
      await tenderingSystem.announceWinner(tenderId, vendor1.address);

      await expect(
        tenderingSystem.announceWinner(tenderId, vendor2.address)
      ).to.be.revertedWith("Winner already announced");
    });

    it("Should not allow announcing non-bidding vendor as winner", async function () {
      await time.increaseTo(deadline + 1);

      await expect(
        tenderingSystem.announceWinner(tenderId, vendor3.address)
      ).to.be.revertedWith("Winner must have submitted a bid");
    });

    it("Should not allow non-admin to announce winner", async function () {
      await time.increaseTo(deadline + 1);

      await expect(
        tenderingSystem.connect(vendor1).announceWinner(tenderId, vendor1.address)
      ).to.be.revertedWith("Only authorized admins can perform this action");
    });
  });

  describe("View Functions", function () {
    beforeEach(async function () {
      // Create multiple tenders
      const deadline1 = (await time.latest()) + 86400;
      const deadline2 = (await time.latest()) + 172800;
      const pastDeadline = (await time.latest()) + 3600;

      await tenderingSystem.createTender(
        "Tender 1",
        "Description 1",
        "hash1",
        deadline1,
        ethers.parseEther("10")
      );

      await tenderingSystem.createTender(
        "Tender 2",
        "Description 2",
        "hash2",
        deadline2,
        ethers.parseEther("20")
      );

      await tenderingSystem.createTender(
        "Tender 3",
        "Description 3",
        "hash3",
        pastDeadline,
        ethers.parseEther("15")
      );

      // Register vendor and submit bid
      await tenderingSystem.connect(vendor1).registerVendor();
      await tenderingSystem.connect(vendor1).submitBid(
        1,
        ethers.parseEther("8"),
        "ipfs://proposal"
      );
    });

    it("Should return all active tenders", async function () {
      const activeTenders = await tenderingSystem.getActiveTenders();
      expect(activeTenders.length).to.equal(3);
    });

    it("Should return correct number of bids", async function () {
      const bidCount = await tenderingSystem.getBidCount(1);
      expect(bidCount).to.equal(1);
    });

    it("Should check if vendor has submitted bid", async function () {
      const hasBid = await tenderingSystem.hasVendorSubmittedBid(1, vendor1.address);
      expect(hasBid).to.be.true;

      const hasNotBid = await tenderingSystem.hasVendorSubmittedBid(1, vendor2.address);
      expect(hasNotBid).to.be.false;
    });

    it("Should return all bids for a tender", async function () {
      await tenderingSystem.connect(vendor2).registerVendor();
      await tenderingSystem.connect(vendor2).submitBid(
        1,
        ethers.parseEther("7"),
        "ipfs://proposal2"
      );

      const bids = await tenderingSystem.getTenderBids(1);
      expect(bids.length).to.equal(2);
    });

    it("Should return tender winner info", async function () {
      const tender = await tenderingSystem.getTender(1);
      await time.increaseTo(tender.deadline + 1n); // Use BigInt
      await tenderingSystem.announceWinner(1, vendor1.address);

      const [winner, announced] = await tenderingSystem.getTenderWinner(1);
      expect(winner).to.equal(vendor1.address);
      expect(announced).to.be.true;
    });
  });
});