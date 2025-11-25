const hre = require("hardhat");

async function main() {
  const newAdminAddress = "0x248850447ad1fe19477959f95f87ae3fbc232b92"; 

  console.log("Authorizing new admin:", newAdminAddress);

  const [deployer] = await hre.ethers.getSigners();
  console.log("Using deployer account:", deployer.address);

  const TenderingSystem = await hre.ethers.getContractFactory("TenderingSystem");
  const contract = TenderingSystem.attach("0x818Aa1088E72A68361e745f04e38fde4006Cd11a");

  const tx = await contract.authorizeAdmin(newAdminAddress);
  await tx.wait();

  console.log("✅ New admin authorized successfully!");
  
  // Verify
  const isAdmin = await contract.isAdmin(newAdminAddress);
  console.log("Is admin?", isAdmin);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });