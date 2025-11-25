// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract TenderingSystem {
    // Structs
    struct Tender {
        uint256 id;
        string title;
        string description;
        string documentsHash; // Firebase storage reference/hash
        address admin;
        uint256 deadline;
        uint256 budget;
        bool isActive;
        bool winnerAnnounced;
        address winner;
        uint256 createdAt;
    }

    struct Bid {
        uint256 bidId;
        uint256 tenderId;
        address vendor;
        uint256 amount;
        string proposalHash; // Firebase storage reference for bid documents
        uint256 submittedAt;
        bool isValid;
    }

    // State variables
    address public owner;
    uint256 public tenderCount;
    uint256 public bidCount;

    mapping(uint256 => Tender) public tenders;
    mapping(uint256 => Bid[]) public tenderBids; // All bids for a tender
    mapping(address => bool) public authorizedAdmins;
    mapping(address => bool) public registeredVendors;
    mapping(uint256 => mapping(address => bool)) public hasVendorBid; // Prevent duplicate bids

    // Events
    event TenderCreated(
        uint256 indexed tenderId,
        string title,
        address indexed admin,
        uint256 deadline,
        uint256 budget
    );

    event BidSubmitted(
        uint256 indexed bidId,
        uint256 indexed tenderId,
        address indexed vendor,
        uint256 amount,
        uint256 timestamp
    );

    event WinnerAnnounced(
        uint256 indexed tenderId,
        address indexed winner,
        uint256 amount
    );

    event VendorRegistered(address indexed vendor);
    event AdminAuthorized(address indexed admin);
    event AdminRevoked(address indexed admin);

    // Modifiers
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can perform this action");
        _;
    }

    modifier onlyAdmin() {
        require(
            authorizedAdmins[msg.sender] || msg.sender == owner,
            "Only authorized admins can perform this action"
        );
        _;
    }

    modifier onlyRegisteredVendor() {
        require(registeredVendors[msg.sender], "Vendor not registered");
        _;
    }

    modifier tenderExists(uint256 _tenderId) {
        require(_tenderId > 0 && _tenderId <= tenderCount, "Tender does not exist");
        _;
    }

    modifier tenderActive(uint256 _tenderId) {
        require(tenders[_tenderId].isActive, "Tender is not active");
        require(block.timestamp < tenders[_tenderId].deadline, "Tender deadline has passed");
        require(!tenders[_tenderId].winnerAnnounced, "Winner already announced");
        _;
    }

    // Constructor
    constructor() {
        owner = msg.sender;
        authorizedAdmins[msg.sender] = true;
    }

    // Admin Management Functions
    function authorizeAdmin(address _admin) external onlyOwner {
        require(_admin != address(0), "Invalid address");
        require(!authorizedAdmins[_admin], "Admin already authorized");
        authorizedAdmins[_admin] = true;
        emit AdminAuthorized(_admin);
    }

    function revokeAdmin(address _admin) external onlyOwner {
        require(authorizedAdmins[_admin], "Admin not authorized");
        require(_admin != owner, "Cannot revoke owner");
        authorizedAdmins[_admin] = false;
        emit AdminRevoked(_admin);
    }

    // Vendor Management Functions
    function registerVendor() external {
        require(!registeredVendors[msg.sender], "Vendor already registered");
        registeredVendors[msg.sender] = true;
        emit VendorRegistered(msg.sender);
    }

    function registerVendorByAdmin(address _vendor) external onlyAdmin {
        require(_vendor != address(0), "Invalid address");
        require(!registeredVendors[_vendor], "Vendor already registered");
        registeredVendors[_vendor] = true;
        emit VendorRegistered(_vendor);
    }

    // Tender Management Functions
    function createTender(
        string memory _title,
        string memory _description,
        string memory _documentsHash,
        uint256 _deadline,
        uint256 _budget
    ) external onlyAdmin returns (uint256) {
        require(bytes(_title).length > 0, "Title cannot be empty");
        require(_deadline > block.timestamp, "Deadline must be in the future");
        require(_budget > 0, "Budget must be greater than 0");

        tenderCount++;
        
        tenders[tenderCount] = Tender({
            id: tenderCount,
            title: _title,
            description: _description,
            documentsHash: _documentsHash,
            admin: msg.sender,
            deadline: _deadline,
            budget: _budget,
            isActive: true,
            winnerAnnounced: false,
            winner: address(0),
            createdAt: block.timestamp
        });

        emit TenderCreated(tenderCount, _title, msg.sender, _deadline, _budget);
        return tenderCount;
    }

    function deactivateTender(uint256 _tenderId) 
        external 
        onlyAdmin 
        tenderExists(_tenderId) 
    {
        require(tenders[_tenderId].isActive, "Tender already inactive");
        tenders[_tenderId].isActive = false;
    }

    // Bid Submission Functions
    function submitBid(
        uint256 _tenderId,
        uint256 _amount,
        string memory _proposalHash
    ) 
        external 
        onlyRegisteredVendor 
        tenderExists(_tenderId)
        tenderActive(_tenderId)
        returns (uint256)
    {
        require(_amount > 0, "Bid amount must be greater than 0");
        require(_amount <= tenders[_tenderId].budget, "Bid exceeds tender budget");
        require(!hasVendorBid[_tenderId][msg.sender], "Vendor has already submitted a bid");
        require(bytes(_proposalHash).length > 0, "Proposal hash cannot be empty");

        bidCount++;

        Bid memory newBid = Bid({
            bidId: bidCount,
            tenderId: _tenderId,
            vendor: msg.sender,
            amount: _amount,
            proposalHash: _proposalHash,
            submittedAt: block.timestamp,
            isValid: true
        });

        tenderBids[_tenderId].push(newBid);
        hasVendorBid[_tenderId][msg.sender] = true;

        emit BidSubmitted(bidCount, _tenderId, msg.sender, _amount, block.timestamp);
        return bidCount;
    }

    // Winner Announcement
    function announceWinner(uint256 _tenderId, address _winner)
        external
        onlyAdmin
        tenderExists(_tenderId)
    {
        require(!tenders[_tenderId].winnerAnnounced, "Winner already announced");
        require(block.timestamp >= tenders[_tenderId].deadline, "Tender deadline not reached");
        require(hasVendorBid[_tenderId][_winner], "Winner must have submitted a bid");

        tenders[_tenderId].winner = _winner;
        tenders[_tenderId].winnerAnnounced = true;
        tenders[_tenderId].isActive = false;

        // Find the winning bid amount
        uint256 winningAmount = 0;
        Bid[] memory bids = tenderBids[_tenderId];
        for (uint256 i = 0; i < bids.length; i++) {
            if (bids[i].vendor == _winner) {
                winningAmount = bids[i].amount;
                break;
            }
        }

        emit WinnerAnnounced(_tenderId, _winner, winningAmount);
    }

    // View Functions
    function getTender(uint256 _tenderId) 
        external 
        view 
        tenderExists(_tenderId)
        returns (Tender memory) 
    {
        return tenders[_tenderId];
    }

    function getTenderBids(uint256 _tenderId)
        external
        view
        tenderExists(_tenderId)
        returns (Bid[] memory)
    {
        return tenderBids[_tenderId];
    }

    function getBidCount(uint256 _tenderId)
        external
        view
        tenderExists(_tenderId)
        returns (uint256)
    {
        return tenderBids[_tenderId].length;
    }

    function getActiveTenders() external view returns (uint256[] memory) {
        uint256 activeCount = 0;
        
        // Count active tenders
        for (uint256 i = 1; i <= tenderCount; i++) {
            if (tenders[i].isActive && block.timestamp < tenders[i].deadline) {
                activeCount++;
            }
        }

        // Create array of active tender IDs
        uint256[] memory activeTenderIds = new uint256[](activeCount);
        uint256 index = 0;
        
        for (uint256 i = 1; i <= tenderCount; i++) {
            if (tenders[i].isActive && block.timestamp < tenders[i].deadline) {
                activeTenderIds[index] = i;
                index++;
            }
        }

        return activeTenderIds;
    }

    function hasVendorSubmittedBid(uint256 _tenderId, address _vendor)
        external
        view
        returns (bool)
    {
        return hasVendorBid[_tenderId][_vendor];
    }

    function isVendorRegistered(address _vendor) external view returns (bool) {
        return registeredVendors[_vendor];
    }

    function isAdmin(address _address) external view returns (bool) {
        return authorizedAdmins[_address];
    }

    function getTenderWinner(uint256 _tenderId)
        external
        view
        tenderExists(_tenderId)
        returns (address winner, bool announced)
    {
        return (tenders[_tenderId].winner, tenders[_tenderId].winnerAnnounced);
    }

    function getVendorBid(uint256 _tenderId, address _vendor)
        external
        view
        tenderExists(_tenderId)
        returns (Bid memory)
    {
        require(hasVendorBid[_tenderId][_vendor], "Vendor has not submitted a bid");
        
        Bid[] memory bids = tenderBids[_tenderId];
        for (uint256 i = 0; i < bids.length; i++) {
            if (bids[i].vendor == _vendor) {
                return bids[i];
            }
        }
        
        revert("Bid not found");
    }
}