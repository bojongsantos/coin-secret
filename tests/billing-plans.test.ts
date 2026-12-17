import test from "node:test";
import assert from "node:assert/strict";
import {
  billingPlan,
  billingQuote,
  BILLING_PERIODS,
  isBillingPeriod,
  formatMoney,
  savingsPercent,
} from "@/core/domain/billing/plans";

test("the headline savings are what the prices actually add up to", () => {
  // The badge and the price sit next to each other on the pricing page. If the
  // percentage were typed in rather than derived, one could be edited without
  // the other and the page would quietly misquote the discount.
  assert.equal(savingsPercent("monthly"), 0);
  assert.equal(savingsPercent("sixMonth"), 16);
  assert.equal(savingsPercent("annual"), 24);
});

test("Rupiah is formatted without spaces or fractions", () => {
  assert.equal(formatMoney(0), "Rp0");
  assert.equal(formatMoney(99_000), "Rp99.000");
});

test("access granted matches the months paid for", () => {
  // Roughly thirty days a month, and never short of it: a customer must not
  // lose days to the calendar.
  for (const period of BILLING_PERIODS) {
    const plan = billingPlan(period);
    assert.ok(
      plan.days >= plan.months * 30,
      `${period} charges for ${plan.months} months but grants only ${plan.days} days`,
    );
  }
});

test("only the three known periods are accepted", () => {
  for (const period of BILLING_PERIODS) assert.equal(isBillingPeriod(period), true);
  for (const junk of ["weekly", "", "MONTHLY", null, 12]) {
    assert.equal(isBillingPeriod(junk), false, `${String(junk)} must be rejected`);
  }
});

test("each provider charges and displays the same currency and amount", () => {
  for (const provider of ["nowpayments", "nowpayments-sandbox", "midtrans"]) {
    assert.deepEqual(billingQuote("monthly", provider), { currency: "IDR", total: 99000, perMonth: 99000 });
    assert.deepEqual(billingQuote("sixMonth", provider), { currency: "IDR", total: 499000, perMonth: 83000 });
    assert.deepEqual(billingQuote("annual", provider), { currency: "IDR", total: 899000, perMonth: 75000 });
  }
  assert.equal(billingQuote("monthly", "unknown-provider"), null);
});
