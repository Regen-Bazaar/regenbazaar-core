// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { Test } from "forge-std/Test.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { IERC20Permit } from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import { TimelockController } from "@openzeppelin/contracts/governance/TimelockController.sol";
import {
    IEAS,
    AttestationRequest,
    AttestationRequestData
} from "@ethereum-attestation-service/eas-contracts/IEAS.sol";

import { TRWIV5 } from "../../src/generation5/TRWIV5.sol";
import { RegenPrimarySaleV4 } from "../../src/generation5/RegenPrimarySaleV4.sol";
import { RegenCart } from "../../src/generation5/RegenCart.sol";
import { DeployCart } from "../../script/DeployCart.s.sol";

/// @dev The cart against the deployed contracts, on a copy of the network. Skipped unless CART_FORK names a file in
///      deployments/ and the test runs with --fork-url. Rights are given the real way: the admin Safe schedules the
///      call at the timelock, 48 hours pass, the Safe executes it. Nothing is sent to the network.
contract RegenCartForkTest is Test {
    RegenPrimarySaleV4 internal sale;
    TRWIV5 internal trwi;
    IERC20 internal usdc;
    IEAS internal eas;
    TimelockController internal timelock;
    address internal safe;
    address internal attester;
    bytes32 internal schemaUID;
    RegenCart internal cart;

    address internal creator = makeAddr("cart-fork-creator");
    address internal partner = makeAddr("cart-fork-partner");
    address internal buyer;
    uint256 internal buyerPk;
    address internal signer;
    uint256 internal signerPk;

    function setUp() public {
        string memory name = vm.envOr("CART_FORK", string(""));
        if (bytes(name).length == 0) vm.skip(true);
        string memory j = vm.readFile(string.concat("deployments/", name, ".json"));
        require(vm.parseJsonUint(j, ".chainId") == block.chainid, "--fork-url is another network");
        sale = RegenPrimarySaleV4(vm.parseJsonAddress(j, ".generation5.contracts.RegenPrimarySaleV4"));
        trwi = TRWIV5(vm.parseJsonAddress(j, ".generation5.contracts.TRWIV5Proxy"));
        timelock = TimelockController(
            payable(vm.parseJsonAddress(j, ".generation5.contracts.TimelockController"))
        );
        usdc = IERC20(vm.parseJsonAddress(j, ".generation5.external.USDC"));
        eas = IEAS(vm.parseJsonAddress(j, ".generation5.external.EAS"));
        schemaUID = vm.parseJsonBytes32(j, ".generation5.schemaUID");
        attester = vm.parseJsonAddress(j, ".generation5.roles.attester");
        safe = vm.envAddress("CART_FORK_SAFE");
        (buyer, buyerPk) = makeAddrAndKey("cart-fork-buyer");
        (signer, signerPk) = makeAddrAndKey("cart-fork-signer");

        DeployCart d = new DeployCart();
        d.check(address(sale));
        cart = new RegenCart(address(sale));
        _throughTheTimelock(d.grantCall(address(cart)));
        // The real voucher key stays on the server; a test key signs here.
        _throughTheTimelock(abi.encodeCall(sale.grantRole, (sale.SIGNER_ROLE(), signer)));
        assertTrue(sale.hasRole(sale.PAYER_ROLE(), address(cart)));
    }

    function _throughTheTimelock(bytes memory data) internal {
        uint256 delay = timelock.getMinDelay();
        assertEq(delay, 48 hours);
        vm.prank(safe);
        timelock.schedule(address(sale), 0, data, bytes32(0), keccak256(data), delay);
        vm.warp(block.timestamp + delay);
        vm.prank(safe);
        timelock.execute(address(sale), 0, data, bytes32(0), keccak256(data));
    }

    function _claim(uint256 i) internal view returns (TRWIV5.Claim memory) {
        bool withPartner = i % 2 == 1;
        return TRWIV5.Claim({
            creator: creator,
            impactValue: 1000 ether,
            metadataURI: string.concat(
                "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi/", vm.toString(i)
            ),
            proofLevel: 2,
            methodologyVersion: "v0.2",
            validator: attester,
            partner: withPartner ? partner : address(0),
            transferable: true,
            maxEditions: 100,
            minPriceUsd: 5e6,
            partnerFeeBps: withPartner ? 500 : 0,
            royaltyBps: 250,
            resaleFeeBps: 250,
            resalePartnerBps: withPartner ? 250 : 0
        });
    }

    function _attest(TRWIV5.Claim memory cl) internal returns (bytes32) {
        bytes memory full = abi.encode(cl);
        bytes memory data = new bytes(full.length - 32); // EAS stores the fields without the struct's offset word
        for (uint256 i = 0; i < data.length; ++i) {
            data[i] = full[i + 32];
        }
        vm.prank(attester);
        return eas.attest(
            AttestationRequest({
                schema: schemaUID,
                data: AttestationRequestData({
                    recipient: creator,
                    expirationTime: 0,
                    revocable: false,
                    refUID: bytes32(0),
                    data: data,
                    value: 0
                })
            })
        );
    }

    function _items(uint256 n) internal returns (RegenCart.Item[] memory items, uint256 total) {
        items = new RegenCart.Item[](n);
        bytes32[] memory uids = new bytes32[](n);
        for (uint256 i = 0; i < n; ++i) {
            uids[i] = _attest(_claim(i));
        }
        vm.warp(block.timestamp + 24 hours);
        for (uint256 i = 0; i < n; ++i) {
            TRWIV5.Claim memory cl = _claim(i);
            RegenPrimarySaleV4.Voucher memory v = RegenPrimarySaleV4.Voucher({
                tokenId: uint256(uids[i]),
                creator: creator,
                totalIV: cl.impactValue,
                maxEditions: cl.maxEditions,
                pricePerEdition: 10e6 + i * 1_234_567,
                currency: address(usdc),
                beneficiary: creator,
                recipient: buyer,
                easUID: uids[i],
                metadataURI: cl.metadataURI,
                royaltyBps: cl.royaltyBps,
                feeBps: 250,
                partner: cl.partner,
                partnerFeeBps: cl.partnerFeeBps,
                resaleFeeBps: cl.resaleFeeBps,
                resalePartnerBps: cl.resalePartnerBps,
                mintCap: cl.maxEditions,
                nonce: 0,
                deadline: block.timestamp + 10 minutes
            });
            (uint8 vv, bytes32 r, bytes32 s) = vm.sign(signerPk, sale.hashVoucher(v));
            items[i] =
                RegenCart.Item({ voucher: v, amount: 1 + i % 3, signature: abi.encodePacked(r, s, vv) });
            total += items[i].amount * v.pricePerEdition;
        }
    }

    function _permit(uint256 value, uint256 deadline) internal view returns (uint8, bytes32, bytes32) {
        bytes32 h = keccak256(
            abi.encode(
                keccak256(
                    "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
                ),
                buyer,
                address(cart),
                value,
                IERC20Permit(address(usdc)).nonces(buyer),
                deadline
            )
        );
        return vm.sign(
            buyerPk,
            keccak256(abi.encodePacked("\x19\x01", IERC20Permit(address(usdc)).DOMAIN_SEPARATOR(), h))
        );
    }

    /// @dev One signature, one transaction, with the network's own USDC.
    function _buy(uint256 n) internal {
        (RegenCart.Item[] memory items, uint256 total) = _items(n);
        deal(address(usdc), buyer, total);
        address feeRecipient = sale.feeRecipient();
        uint256 platformBefore = usdc.balanceOf(feeRecipient);
        uint256 d = block.timestamp + 10 minutes;
        (uint8 v, bytes32 r, bytes32 s) = _permit(total, d);

        bytes memory data = abi.encodeCall(RegenCart.buyWithPermit, (items, address(usdc), total, d, v, r, s));
        vm.prank(buyer);
        uint256 g = gasleft();
        (bool ok,) = address(cart).call(data);
        g -= gasleft();
        assertTrue(ok);
        emit log_named_uint(string.concat("execution gas, impacts: ", vm.toString(n)), g);
        emit log_named_uint("calldata bytes", data.length);

        for (uint256 i = 0; i < n; ++i) {
            assertEq(trwi.balanceOf(buyer, items[i].voucher.tokenId), items[i].amount);
        }
        uint256 paid =
            usdc.balanceOf(creator) + usdc.balanceOf(partner) + usdc.balanceOf(feeRecipient) - platformBefore;
        assertEq(paid, total);
        assertEq(usdc.balanceOf(buyer), 0);
        assertEq(usdc.balanceOf(address(cart)), 0);
        assertEq(usdc.allowance(address(cart), address(sale)), 0);
        assertEq(usdc.allowance(buyer, address(cart)), 0);
    }

    function test_Fork_Cart1() public {
        _buy(1);
    }

    function test_Fork_Cart3() public {
        _buy(3);
    }

    function test_Fork_Cart10() public {
        _buy(10);
    }

    function test_Fork_RoleTakenBack_StopsTheCart() public {
        _throughTheTimelock(abi.encodeCall(sale.revokeRole, (sale.PAYER_ROLE(), address(cart))));
        (RegenCart.Item[] memory items, uint256 total) = _items(2);
        deal(address(usdc), buyer, total);
        vm.startPrank(buyer);
        usdc.approve(address(cart), total);
        vm.expectRevert(RegenPrimarySaleV4.PayerNotAllowed.selector);
        cart.buy(items, address(usdc), total);
        vm.stopPrank();
        assertEq(usdc.balanceOf(buyer), total);
    }
}
