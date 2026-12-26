// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { IERC20Permit } from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import { RegenPrimarySaleV4 } from "./RegenPrimarySaleV4.sol";

/// @title  RegenCart: several impacts bought in one transaction, all of them or none
/// @notice The buyer brings one signed voucher per impact. The cart takes the total from the buyer and redeems every
///         voucher at RegenPrimarySaleV4 in the same transaction: the editions go straight to the buyer, the money
///         straight to the impact creators, their partners and Regen Bazaar. Nothing stays here.
/// @dev    Holds PAYER_ROLE on the sale, which lets it pay for another wallet. The site checks the wallet a voucher
///         names (sanctions, sales switch), so the cart accepts only vouchers made out to its own caller: whoever
///         was checked is whoever pays. No owner, no settings, not upgradeable; to retire it, the timelock revokes
///         PAYER_ROLE. Prices, limits, signatures and the coin allowlist are checked by the sale.
contract RegenCart is ReentrancyGuard {
    using SafeERC20 for IERC20;

    RegenPrimarySaleV4 public immutable sale;

    struct Item {
        RegenPrimarySaleV4.Voucher voucher;
        uint256 amount; // editions
        bytes signature; // the site's signature over the voucher
    }

    /// @notice One paid cart. Every impact in it also has its own `Sold` record at the sale, with this contract as payer.
    event CartBought(address indexed buyer, address indexed currency, uint256 impacts, uint256 total);

    error NoSale();
    error EmptyCart();
    error NotYourVoucher();
    error BadCurrency();
    error MixedCurrencies();
    error WrongTotal(uint256 total);

    constructor(address sale_) {
        if (sale_.code.length == 0) revert NoSale();
        sale = RegenPrimarySaleV4(sale_);
    }

    /// @notice Buy every item. The buyer has approved `total` of `currency` to this contract.
    /// @param total What the buyer agreed to pay; anything but the exact sum of the items is refused.
    function buy(Item[] calldata items, address currency, uint256 total) external nonReentrant {
        _buy(items, currency, total);
    }

    /// @notice Same, with the approval given as an EIP-2612 signature, so the buyer sends one transaction.
    function buyWithPermit(
        Item[] calldata items,
        address currency,
        uint256 total,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        // Before the first call to `currency`: this contract holds a role, so it never calls an address the caller made up.
        if (!sale.allowedCurrency(currency)) revert BadCurrency();
        // Anyone may submit the buyer's permit first; then this call fails, but the approval is already there. If it
        // is not there, the transfer below stops the purchase.
        try IERC20Permit(currency).permit(msg.sender, address(this), total, deadline, v, r, s) { } catch { }
        _buy(items, currency, total);
    }

    function _buy(Item[] calldata items, address currency, uint256 total) private {
        uint256 n = items.length;
        if (n == 0) revert EmptyCart();
        uint256 sum;
        for (uint256 i = 0; i < n; ++i) {
            RegenPrimarySaleV4.Voucher calldata voucher = items[i].voucher;
            if (voucher.recipient != msg.sender) revert NotYourVoucher();
            if (voucher.currency != currency) revert MixedCurrencies();
            sum += items[i].amount * voucher.pricePerEdition;
        }
        if (sum != total) revert WrongTotal(sum);

        // The sale takes exactly `amount * pricePerEdition` per item, so the money and the approval end at zero.
        IERC20(currency).safeTransferFrom(msg.sender, address(this), total);
        IERC20(currency).forceApprove(address(sale), total);
        for (uint256 i = 0; i < n; ++i) {
            sale.redeem(items[i].voucher, items[i].amount, items[i].signature);
        }
        emit CartBought(msg.sender, currency, n, total);
    }
}
