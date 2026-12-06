export {};

declare global {
  interface Window {
    __AVIRA_CONFIG__?: {
      paymentTestMode?: boolean;
      flags?: {
        BOOKING_ENABLED: boolean;
        PAYMENTS_ENABLED: boolean;
        NOTIFICATIONS_ENABLED: boolean;
        PASSWORD_AUTH_ENABLED: boolean;
        REPORTS_ENABLED: boolean;
        PARTNER_DOCS_ENABLED: boolean;
      };
      analyticsEndpoint?: string;
      analyticsWebsiteId?: string;
    };
  }
}
