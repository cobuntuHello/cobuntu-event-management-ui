import { createContext, useContext } from "react";

/**
 * True where the event's currency is set once for every ticket (T-519): the
 * manage page's Tickets header, beside "Add ticket type". The ticket editor
 * then shows the currency instead of a control of its own, so one event
 * cannot be split across currencies. The create wizard says the same through
 * draftMode + the v2 window; this carries it to /manage, where neither is set.
 *
 * A context rather than a prop: the price field sits three components down
 * (PriceEditModal -> TierEditView -> BasicsStep) on several paths.
 */
export const ItemCurrencyContext = createContext(false);

export function useItemCurrency(): boolean {
  return useContext(ItemCurrencyContext);
}
