// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Script, console2 } from "forge-std/Script.sol";

import { RegenPrimarySaleV4 } from "../src/generation5/RegenPrimarySaleV4.sol";
import { RegenCart } from "../src/generation5/RegenCart.sol";

/// @notice Deploys RegenCart for one network's RegenPrimarySaleV4. The deployer keeps no right on it: the cart has no
///         owner. It cannot sell anything until the timelock grants it PAYER_ROLE on the sale; the run prints that call.
/// @dev    Env: DEPLOYER_PRIVATE_KEY, G5_SALE_ADDRESS.
contract DeployCart is Script {
    error NotTheSale(address sale);

    function run() external returns (RegenCart cart) {
        address sale = vm.envAddress("G5_SALE_ADDRESS");
        check(sale);
        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        cart = new RegenCart(sale);
        vm.stopBroadcast();
        console2.log("RegenCart", address(cart));
        console2.log("Call for the timelock, target", sale);
        console2.logBytes(grantCall(address(cart)));
    }

    /// @dev Generation 5 sale of this chain and no other contract: only version 4 has PAYER_ROLE and this voucher. On
    ///      the two main networks it must be the very address recorded in deployments/.
    function check(address sale) public view {
        if (sale.code.length == 0) revert NotTheSale(sale);
        if (block.chainid == 42220) _recorded("celo-mainnet", sale);
        if (block.chainid == 42161) _recorded("arbitrum-one", sale);
        (, string memory name, string memory version, uint256 chainId, address self,,) =
            RegenPrimarySaleV4(sale).eip712Domain();
        if (chainId != block.chainid || self != sale) revert NotTheSale(sale);
        if (
            keccak256(bytes(name)) != keccak256("RegenPrimarySale")
                || keccak256(bytes(version)) != keccak256("4")
        ) {
            revert NotTheSale(sale);
        }
    }

    function _recorded(string memory network, address sale) internal view {
        string memory j = vm.readFile(string.concat("deployments/", network, ".json"));
        if (vm.parseJsonAddress(j, ".generation5.contracts.RegenPrimarySaleV4") != sale) {
            revert NotTheSale(sale);
        }
    }

    function grantCall(address cart) public pure returns (bytes memory) {
        return abi.encodeWithSignature("grantRole(bytes32,address)", keccak256("PAYER_ROLE"), cart);
    }
}
