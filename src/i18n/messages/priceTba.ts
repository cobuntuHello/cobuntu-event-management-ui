/**
 * English copy for price to be announced (docs/features/price-tba.md in the
 * backend): the wizard's switch, the Pricing tile and the Price window
 * (boards PtWizard, PtManagePricing, PtPrice). See ../messages.en.ts.
 */
export const PRICE_TBA_MESSAGES_EN = {
  eventsUi: {
    manageUi: {
      priceTba: {
        // The wizard's Tickets section.
        switchTitle: "Price to be announced",
        switchSub: "The event shows \u201cPrice to be announced\u201d in place of a price. Nobody can sign up until you announce it.",
        ticketsSub: "What people pay. Not sure yet? Announce it later.",
        addTicketHint: "Optional. You can set tickets up now: only you see their prices until you announce them.",
        extrasSub: "Optional. Add-ons to your ticket prices, shown once you announce them.",
        // The Sign-up opens row and tile while the price is hidden.
        signupRowSub: "After you announce the price. Until then, people can join the interest list.",
        signupRowSubNoList: "After you announce the price.",
        // The Pricing tile.
        tileValueTba: "To be announced",
        tileValueShown: "Shown",
        tileSubTba: "Shown in place of {price}",
        tileSubTbaNoPrice: "Shown in place of the price",
        tileSubShown: "On the event page and in lists",
        // The tickets list on Pricing.
        ticketsIntro: "What buyers can pick. Prices stay hidden until you announce them.",
        notShownYet: "Not shown yet",
        // The Price window.
        title: "Price",
        subtitle: "What people see before you're ready to say what it costs.",
        show: "Show the ticket prices",
        showSub: "{price} on the event page and in lists",
        showSubNoPrice: "On the event page and in lists",
        tba: "To be announced",
        tbaSub: "\u201cPrice to be announced\u201d until you change it",
        note: "While it's to be announced, nobody can sign up. Showing the prices doesn't open sign-up by itself: it follows Sign-up opens, set to {setting}.",
        foot: "Nobody is emailed when you change this.",
        save: "Save",
        announced: "Prices are shown",
        hidden: "Price to be announced",
      },
    },
  },
};
