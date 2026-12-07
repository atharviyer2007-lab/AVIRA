export {};

declare global {
  interface Window {
    __AVIRA_CONFIG__?: {
      paymentTestMode?: boolean;
      googleClientId?: string;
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

  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize(options: { client_id: string; callback: (response: { credential?: string }) => void }): void;
          renderButton(element: HTMLElement, options: { theme?: string; size?: string; text?: string; shape?: string; width?: number }): void;
        };
      };
    };
  }
}
