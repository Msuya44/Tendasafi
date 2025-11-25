const hre = require("hardhat");

async function main() {
  console.log("Deploying TenderingSystem to Sepolia...");

  // Get the deployer account
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  
  // Check balance
  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Account balance:", hre.ethers.formatEther(balance), "ETH");

  // Get the contract factory
  const TenderingSystem = await hre.ethers.getContractFactory("TenderingSystem");
  
  // Deploy the contract
  console.log("Deployment in progress...");
  const tenderingSystem = await TenderingSystem.deploy();
  
  // Wait for deployment to finish
  await tenderingSystem.waitForDeployment();
  
  const contractAddress = await tenderingSystem.getAddress();
  
  console.log("✅ TenderingSystem deployed successfully!");
  console.log("📍 Contract Address:", contractAddress);
  console.log("🔗 View on Etherscan:", `https://sepolia.etherscan.io/address/${contractAddress}`);
  
  // Wait for block confirmations
  console.log("⏳ Waiting for block confirmations...");
  await tenderingSystem.deploymentTransaction().wait(6);
  
  console.log("✅ Deployment confirmed!");
  
  // Verify contract on Etherscan (if API key is set)
  if (process.env.ETHERSCAN_API_KEY) {
    console.log("🔍 Verifying contract on Etherscan...");
    try {
      await hre.run("verify:verify", {
        address: contractAddress,
        constructorArguments: [],
      });
      console.log("✅ Contract verified on Etherscan!");
    } catch (error) {
      if (error.message.toLowerCase().includes("already verified")) {
        console.log("✅ Contract already verified!");
      } else {
        console.error("❌ Verification failed:", error.message);
      }
    }
  } else {
    console.log("⚠️  Etherscan API key not found. Skipping verification.");
    console.log("💡 To verify later, run:");
    console.log(`npx hardhat verify --network sepolia ${contractAddress}`);
  }
  
  // Save deployment info
  const fs = require('fs');
  const deploymentInfo = {
    contractAddress: contractAddress,
    network: "sepolia",
    deployedAt: new Date().toISOString(),
    etherscanUrl: `https://sepolia.etherscan.io/address/${contractAddress}`
  };
  
  fs.writeFileSync(
    'deployment-info.json',
    JSON.stringify(deploymentInfo, null, 2)
  );
  
  console.log("📝 Deployment info saved to deployment-info.json");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Deployment failed:", error);
    process.exit(1);
  });