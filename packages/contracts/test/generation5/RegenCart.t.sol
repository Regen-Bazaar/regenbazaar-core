// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { ERC20Permit } from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import { ERC1155Holder } from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { IERC20Errors } from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";

import { Generation5Base, MockCoin } from "./Generation5Base.sol";
import { TRWIV5 } from "../../src/generation5/TRWIV5.sol";
import { RegenPrimarySaleV4 } from "../../src/generation5/RegenPrimarySaleV4.sol";
import { RegenCart } from "../../src/generation5/RegenCart.sol";
import { DeployCart } from "../../script/DeployCart.s.sol";

contract PermitCoin is ERC20Permit {
    constructor() ERC20("USD Coin", "USDC") ERC20Permit("USD Coin") { }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @dev A buyer that is a contract and tries to use the cart again while it is being served.
contract GreedyBuyer is ERC1155Holder {
    RegenCart internal cart;
    bytes internal again;
    bytes4 public refusedWith;

    constructor(RegenCart cart_) {
        cart = cart_;
    }

    function go(address coin, uint256 total, bytes calldata first, bytes calldata second) external {
        again = second;
        ERC20(coin).approve(address(cart), 2 * total);
        (bool ok, bytes memory err) = address(cart).call(first);
        if (!ok) {
            assembly {
                revert(add(err, 32), mload(err))
            }
        }
    }

    function onERC1155Received(address a, address b, uint256 c, uint256 d, bytes memory e)
        public
        override
        returns (bytes4)
    {
        (bool ok, bytes memory err) = address(cart).call(again);
        if (!ok) refusedWith = bytes4(err);
        return super.onERC1155Received(a, b, c, d, e);
    }
}

contract RegenCartTest is Generation5Base {
    RegenCart internal cart;
    PermitCoin internal usdc;
    uint256 internal buyerPk;
    uint256 internal salt;

    function setUp() public override {
        super.setUp();
        (buyer, buyerPk) = makeAddrAndKey("buyer");
        usdc = new PermitCoin();
        cart = new RegenCart(address(sale));
        vm.startPrank(admin);
        sale.setCurrencyAllowed(address(usdc), true);
        sale.grantRole(sale.PAYER_ROLE(), address(cart));
        vm.stopPrank();
    }

    // ---- helpers ----

    /// @dev `n` different impacts on sale, every second one from the partner; item i holds i + 1 editions.
    function _items(uint256 n, address to) internal returns (RegenCart.Item[] memory items, uint256 total) {
        items = new RegenCart.Item[](n);
        bytes32[] memory uids = new bytes32[](n);
        address[] memory partners = new address[](n);
        for (uint256 i = 0; i < n; ++i) {
            TRWIV5.Claim memory cl = _claim(i % 2 == 1 ? partner : address(0));
            cl.metadataURI = string.concat(URI, vm.toString(++salt));
            partners[i] = cl.partner;
            uids[i] = _attestNow(cl);
        }
        vm.warp(block.timestamp + 24 hours);
        for (uint256 i = 0; i < n; ++i) {
            TRWIV5.Claim memory cl = _claim(partners[i]);
            cl.metadataURI = string.concat(URI, vm.toString(salt - n + i + 1));
            RegenPrimarySaleV4.Voucher memory v = _voucher(uids[i], cl);
            v.currency = address(usdc);
            v.recipient = to;
            v.pricePerEdition = PRICE + i * 1_234_567;
            items[i] = RegenCart.Item({ voucher: v, amount: i + 1, signature: _signWith(v, signerPk) });
            total += (i + 1) * v.pricePerEdition;
        }
    }

    function _pay(address who, uint256 total) internal {
        usdc.mint(who, total);
        vm.prank(who);
        usdc.approve(address(cart), total);
    }

    function _permit(uint256 pk, uint256 value, uint256 deadline)
        internal
        view
        returns (uint8 v, bytes32 r, bytes32 s)
    {
        address owner = vm.addr(pk);
        bytes32 h = keccak256(
            abi.encode(
                keccak256(
                    "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
                ),
                owner,
                address(cart),
                value,
                usdc.nonces(owner),
                deadline
            )
        );
        return vm.sign(pk, keccak256(abi.encodePacked("\x19\x01", usdc.DOMAIN_SEPARATOR(), h)));
    }

    function _nothingLeft() internal view {
        assertEq(usdc.balanceOf(address(cart)), 0, "money left in the cart");
        assertEq(usdc.allowance(address(cart), address(sale)), 0, "approval left to the sale");
    }

    function _nothingBought(RegenCart.Item[] memory items, address who, uint256 money) internal view {
        assertEq(usdc.balanceOf(who), money);
        for (uint256 i = 0; i < items.length; ++i) {
            assertEq(trwi.balanceOf(who, items[i].voucher.tokenId), 0);
        }
        _nothingLeft();
    }

    // ---- buying ----

    function test_Buy_EveryImpactToTheBuyer_MoneyToThePayees() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(3, buyer);
        _pay(buyer, total);
        vm.expectEmit(address(cart));
        emit RegenCart.CartBought(buyer, address(usdc), 3, total);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);

        uint256 platform;
        uint256 toPartner;
        for (uint256 i = 0; i < 3; ++i) {
            uint256 paid = items[i].amount * items[i].voucher.pricePerEdition;
            assertEq(trwi.balanceOf(buyer, items[i].voucher.tokenId), i + 1);
            platform += (paid * 250) / 10_000;
            toPartner += (paid * items[i].voucher.partnerFeeBps) / 10_000;
        }
        assertGt(toPartner, 0);
        assertEq(usdc.balanceOf(feeRecipient), platform);
        assertEq(usdc.balanceOf(partner), toPartner);
        assertEq(usdc.balanceOf(creator), total - platform - toPartner);
        assertEq(usdc.balanceOf(buyer), 0);
        assertEq(usdc.allowance(buyer, address(cart)), 0);
        _nothingLeft();
    }

    function test_Buy_FromSeveralMakers_EachPaidTheirOwn() public {
        address[3] memory makers = [makeAddr("maker one"), makeAddr("maker two"), makeAddr("maker three")];
        TRWIV5.Claim[] memory claims = new TRWIV5.Claim[](3);
        bytes32[] memory uids = new bytes32[](3);
        for (uint256 i = 0; i < 3; ++i) {
            claims[i] = _claim(address(0));
            claims[i].creator = makers[i];
            claims[i].metadataURI = string.concat(URI, vm.toString(++salt));
            uids[i] = _attestNow(claims[i]);
        }
        vm.warp(block.timestamp + 24 hours);

        RegenCart.Item[] memory items = new RegenCart.Item[](3);
        uint256[3] memory owed;
        uint256 total;
        for (uint256 i = 0; i < 3; ++i) {
            RegenPrimarySaleV4.Voucher memory v = _voucher(uids[i], claims[i]);
            v.currency = address(usdc);
            v.pricePerEdition = PRICE + i * 1_234_567;
            items[i] = RegenCart.Item({ voucher: v, amount: i + 1, signature: _signWith(v, signerPk) });
            uint256 paid = (i + 1) * v.pricePerEdition;
            total += paid;
            owed[i] = paid - (paid * 250) / 10_000;
        }
        _pay(buyer, total);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);

        for (uint256 i = 0; i < 3; ++i) {
            assertEq(usdc.balanceOf(makers[i]), owed[i], "maker's own share");
            assertEq(trwi.balanceOf(buyer, uint256(uids[i])), i + 1);
        }
        assertEq(usdc.balanceOf(feeRecipient), total - owed[0] - owed[1] - owed[2]);
        assertEq(usdc.balanceOf(creator), 0);
        _nothingLeft();
    }

    function test_Permit_OneTransaction() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(3, buyer);
        usdc.mint(buyer, total);
        (uint8 v, bytes32 r, bytes32 s) = _permit(buyerPk, total, block.timestamp + 600);
        vm.prank(buyer);
        cart.buyWithPermit(items, address(usdc), total, block.timestamp + 600, v, r, s);
        assertEq(trwi.balanceOf(buyer, items[2].voucher.tokenId), 3);
        assertEq(usdc.allowance(buyer, address(cart)), 0);
        _nothingLeft();
    }

    function test_Permit_SubmittedByAStrangerFirst_StillBuys() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        usdc.mint(buyer, total);
        uint256 d = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _permit(buyerPk, total, d);
        vm.prank(stranger);
        usdc.permit(buyer, address(cart), total, d, v, r, s);
        vm.prank(buyer);
        cart.buyWithPermit(items, address(usdc), total, d, v, r, s);
        assertEq(trwi.balanceOf(buyer, items[0].voucher.tokenId), 1);
        _nothingLeft();
    }

    function test_Permit_BadSignature_BuysNothing() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        usdc.mint(buyer, total);
        uint256 d = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _permit(signerPk, total, d);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(cart), 0, total)
        );
        vm.prank(buyer);
        cart.buyWithPermit(items, address(usdc), total, d, v, r, s);
        _nothingBought(items, buyer, total);
    }

    function test_SameImpactTwice_BothCounted() public {
        (RegenCart.Item[] memory one, uint256 each) = _items(1, buyer);
        RegenCart.Item[] memory items = new RegenCart.Item[](2);
        items[0] = one[0];
        items[1] = one[0];
        _pay(buyer, 2 * each);
        vm.prank(buyer);
        cart.buy(items, address(usdc), 2 * each);
        assertEq(trwi.balanceOf(buyer, one[0].voucher.tokenId), 2);
        _nothingLeft();
    }

    // ---- whoever was checked is whoever pays ----

    function test_SomeoneElsesVoucher_Refused_AtAnyPlace() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(3, buyer);
        RegenPrimarySaleV4.Voucher memory other = items[2].voucher;
        other.recipient = buyer2;
        items[2].voucher = other;
        items[2].signature = _signWith(other, signerPk);
        _pay(buyer, total);
        vm.expectRevert(RegenCart.NotYourVoucher.selector);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);
        _nothingBought(items, buyer, total);
    }

    function test_AWalletTheSiteNeverChecked_CannotPayForTheCheckedOne() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        _pay(stranger, total);
        vm.expectRevert(RegenCart.NotYourVoucher.selector);
        vm.prank(stranger);
        cart.buy(items, address(usdc), total);
    }

    function test_AnApprovalToTheCart_IsOnlyUsableByItsOwner() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(1, stranger);
        _pay(buyer, total); // buyer approved, stranger holds a voucher of their own
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(cart), 0, total)
        );
        vm.prank(stranger);
        cart.buy(items, address(usdc), total);
        assertEq(usdc.balanceOf(buyer), total);
    }

    function test_WithoutTheRole_Refused() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        bytes32 role = sale.PAYER_ROLE();
        vm.prank(admin);
        sale.revokeRole(role, address(cart));
        _pay(buyer, total);
        vm.expectRevert(RegenPrimarySaleV4.PayerNotAllowed.selector);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);
        _nothingBought(items, buyer, total);
    }

    // ---- all or nothing ----

    function test_OneSoldOut_NothingBought() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(3, buyer);
        // a copy: a plain assignment would point at the voucher inside `items`
        RegenPrimarySaleV4.Voucher memory rival =
            abi.decode(abi.encode(items[1].voucher), (RegenPrimarySaleV4.Voucher));
        rival.recipient = buyer2;
        usdc.mint(buyer2, EDITIONS * rival.pricePerEdition);
        bytes memory sig = _signWith(rival, signerPk);
        vm.startPrank(buyer2);
        usdc.approve(address(sale), type(uint256).max);
        sale.redeem(rival, EDITIONS, sig);
        vm.stopPrank();

        _pay(buyer, total);
        vm.expectRevert(RegenPrimarySaleV4.ExceedsMintCap.selector);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);
        _nothingBought(items, buyer, total);
    }

    function test_OneExpired_Stale_Withdrawn_OrPaused_NothingBought() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(3, buyer);
        _pay(buyer, total);
        uint256 id = vm.snapshotState();

        vm.warp(items[0].voucher.deadline + 1);
        _stops(items, total, RegenPrimarySaleV4.Expired.selector);
        vm.revertToState(id);

        vm.prank(signer);
        sale.bumpNonce(items[2].voucher.tokenId);
        _stops(items, total, RegenPrimarySaleV4.StaleVoucher.selector);
        vm.revertToState(id);

        _withdraw(items[2].voucher.easUID);
        _stops(items, total, TRWIV5.ImpactIsWithdrawn.selector);
        vm.revertToState(id);

        vm.prank(guardian);
        sale.pause();
        _stops(items, total, Pausable.EnforcedPause.selector);
    }

    function _stops(RegenCart.Item[] memory items, uint256 total, bytes4 err) internal {
        vm.expectPartialRevert(err);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);
        _nothingBought(items, buyer, total);
    }

    // ---- what the buyer agreed to ----

    function test_Total_MustBeExact() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        _pay(buyer, total + 1);
        for (uint256 i = 0; i < 2; ++i) {
            vm.expectRevert(abi.encodeWithSelector(RegenCart.WrongTotal.selector, total));
            vm.prank(buyer);
            cart.buy(items, address(usdc), i == 0 ? total - 1 : total + 1);
        }
        _nothingBought(items, buyer, total + 1);
    }

    function test_MixedCoins_Empty_ZeroEditions_ChangedVoucher_Refused() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        _pay(buyer, total);
        vm.startPrank(buyer);

        vm.expectRevert(RegenCart.EmptyCart.selector);
        cart.buy(new RegenCart.Item[](0), address(usdc), 0);

        vm.expectRevert(RegenCart.MixedCurrencies.selector);
        cart.buy(items, address(usd), total);

        uint256 price = items[0].voucher.pricePerEdition;
        items[0].voucher.pricePerEdition = FLOOR;
        vm.expectRevert(RegenPrimarySaleV4.BadSignature.selector);
        cart.buy(items, address(usdc), total - price + FLOOR);
        items[0].voucher.pricePerEdition = price;

        items[0].amount = 0;
        vm.expectRevert(RegenPrimarySaleV4.BadParams.selector);
        cart.buy(items, address(usdc), total - price);
        vm.stopPrank();
        _nothingBought(items, buyer, total);
    }

    function test_CoinOutsideTheAllowlist_Refused() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(1, buyer);
        PermitCoin fake = new PermitCoin();
        items[0].voucher.currency = address(fake);
        items[0].signature = _signWith(items[0].voucher, signerPk);
        fake.mint(buyer, total);
        vm.startPrank(buyer);
        fake.approve(address(cart), total);
        vm.expectRevert(RegenPrimarySaleV4.BadCurrency.selector);
        cart.buy(items, address(fake), total);
        vm.stopPrank();
    }

    /// The cart holds a role on the sale: it must not be made to call an address of the caller's choice.
    function test_Permit_NeverCallsACoinOutsideTheAllowlist() public {
        (RegenCart.Item[] memory items, uint256 total) = _items(1, buyer);
        address target = makeAddr("target");
        vm.expectCall(target, "", 0);
        vm.expectRevert(RegenCart.BadCurrency.selector);
        vm.prank(buyer);
        cart.buyWithPermit(items, target, total, block.timestamp, 27, bytes32(0), bytes32(0));
    }

    // ---- money that is not the buyer's ----

    function test_MoneySentHereByMistake_IsNeverSpentOnSomeonesCart() public {
        usdc.mint(address(cart), 777);
        (RegenCart.Item[] memory items, uint256 total) = _items(2, buyer);
        _pay(buyer, total);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);
        assertEq(usdc.balanceOf(buyer), 0);
        assertEq(usdc.balanceOf(address(cart)), 777);
        assertEq(usdc.allowance(address(cart), address(sale)), 0);
    }

    function test_Reentry_FromTheReceiverCallback_Refused() public {
        GreedyBuyer greedy = new GreedyBuyer(cart);
        (RegenCart.Item[] memory items, uint256 total) = _items(2, address(greedy));
        usdc.mint(address(greedy), 3 * total);
        bytes memory data = abi.encodeCall(RegenCart.buy, (items, address(usdc), total));
        // The sale refuses reentry as well, so a full second purchase would not show whose guard stopped it. An empty
        // cart never reaches the sale: only the cart's own guard answers with this error.
        RegenCart.Item[] memory none = new RegenCart.Item[](0);
        bytes[3] memory again = [
            data,
            abi.encodeCall(RegenCart.buy, (none, address(usdc), 0)),
            abi.encodeCall(RegenCart.buyWithPermit, (none, address(usdc), 0, 0, 0, bytes32(0), bytes32(0)))
        ];
        for (uint256 i = 0; i < 3; ++i) {
            greedy.go(address(usdc), total, data, again[i]);
            assertEq(greedy.refusedWith(), ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
            assertEq(trwi.balanceOf(address(greedy), items[0].voucher.tokenId), i + 1);
            assertEq(usdc.balanceOf(address(greedy)), (2 - i) * total);
            _nothingLeft();
        }
    }

    function test_Constructor_NeedsASaleContract() public {
        vm.expectRevert(RegenCart.NoSale.selector);
        new RegenCart(stranger);
    }

    function test_DeployCheck_OnlyTheRecordedSale() public {
        DeployCart d = new DeployCart();
        d.check(address(sale));
        vm.expectRevert(abi.encodeWithSelector(DeployCart.NotTheSale.selector, stranger));
        d.check(stranger);
        vm.chainId(42220); // a real sale contract, but not the one recorded for Celo
        vm.expectRevert(abi.encodeWithSelector(DeployCart.NotTheSale.selector, address(sale)));
        d.check(address(sale));
    }

    // ---- any cart ----

    function testFuzz_AnyCart_PaysExactlyItsTotal(
        uint8 size,
        uint96[6] calldata prices,
        uint8[6] calldata amounts
    ) public {
        uint256 n = bound(size, 1, 6);
        (RegenCart.Item[] memory items,) = _items(n, buyer);
        uint256 total;
        for (uint256 i = 0; i < n; ++i) {
            items[i].voucher.pricePerEdition = bound(prices[i], FLOOR, type(uint96).max);
            items[i].amount = bound(amounts[i], 1, EDITIONS);
            items[i].signature = _signWith(items[i].voucher, signerPk);
            total += items[i].amount * items[i].voucher.pricePerEdition;
        }
        _pay(buyer, total);
        vm.prank(buyer);
        cart.buy(items, address(usdc), total);
        for (uint256 i = 0; i < n; ++i) {
            assertEq(trwi.balanceOf(buyer, items[i].voucher.tokenId), items[i].amount);
        }
        assertEq(usdc.balanceOf(creator) + usdc.balanceOf(partner) + usdc.balanceOf(feeRecipient), total);
        assertEq(usdc.balanceOf(buyer), 0);
        _nothingLeft();
    }

    function test_Gas_1_3_10_20() public {
        uint256[4] memory sizes = [uint256(1), 3, 10, 20];
        for (uint256 i = 0; i < 4; ++i) {
            (RegenCart.Item[] memory items, uint256 total) = _items(sizes[i], buyer);
            _pay(buyer, total);
            vm.prank(buyer);
            uint256 g = gasleft();
            cart.buy(items, address(usdc), total);
            emit log_named_uint(string.concat("gas, impacts: ", vm.toString(sizes[i])), g - gasleft());
        }
    }
}
