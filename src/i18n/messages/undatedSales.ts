/**
 * English copy for selling before the date is set (docs/features/dateless-signup.md
 * in the backend, Release 3): the note on Manage > Pricing and the terms window.
 * See ../messages.en.ts.
 */
export const UNDATED_SALES_MESSAGES_EN = {
  eventsUi: {
    manageUi: {
      undatedSales: {
        offerTitle: "Take payments before there is a date",
        offerBody: "Paid tickets and donations are closed while the date is to be announced. You can open them now if you agree to how it works.",
        offerButton: "See how it works",
        onTitle: "You can take payments without a date",
        onNoSales: "Once someone pays, you have 60 days to set the date.",
        onSetBy: "Set the date by {setBy}, or everyone who paid is refunded. The event must be over by {endBy}.",
        endByTitle: "This event must be over by {endBy}",
        endByBody: "Someone paid before the date was set, and we can't hold their money for longer.",
        title: "Before you take payments",
        subtitle: "How it works while your event has no date",
        holdTitle: "You're paid after the event",
        holdBody: "We hold the money until the event is over.",
        deadlineTitle: "You have 60 days to set the date",
        deadlineBody: "They count from the first payment. The event must also be over within 85 days of it.",
        refundTitle: "People can get their money back",
        refundBody: "In full, at any time until the date is announced and for 7 days after. You pay the Stripe fees on these refunds. Buyers always have at least 14 days from paying, unless the event is over first.",
        missedTitle: "No date in time means refunds",
        missedBody: "Everyone who paid gets it all back, and you pay the Stripe fees.",
        agree: "I agree",
        agreeAndSave: "I agree, remove the date",
        accepted: "Saved. Your event can take payments without a date.",
      },
    },
  },
};
