-- M3 auth, admin MFA, email-code, and waitlist schema.
-- Review and test against a restored database before running in production.
-- This migration revokes existing administrator sessions by increasing sessionVersion.

CREATE TABLE `avira_admin_totp_factors` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `secretCiphertext` VARCHAR(512) NOT NULL,
  `enabledAt` TIMESTAMP NULL,
  `pendingExpiresAt` TIMESTAMP NULL,
  `lastCounter` INT NOT NULL DEFAULT -1,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `avira_admin_totp_user_uq` (`userId`),
  CONSTRAINT `avira_admin_totp_user_fk` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE
);

CREATE TABLE `avira_email_login_codes` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `codeHash` VARCHAR(64) NOT NULL,
  `attempts` INT NOT NULL DEFAULT 0,
  `expiresAt` TIMESTAMP NOT NULL,
  `usedAt` TIMESTAMP NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `avira_email_login_codes_hash_uq` (`codeHash`),
  KEY `avira_email_login_codes_user_idx` (`userId`, `createdAt`),
  KEY `avira_email_login_codes_exp_idx` (`expiresAt`),
  CONSTRAINT `avira_email_login_codes_user_fk` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE
);

CREATE TABLE `avira_waitlist_leads` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(160) NOT NULL,
  `email` VARCHAR(320) NOT NULL,
  `emailCanonical` VARCHAR(320) NOT NULL,
  `postalCode` VARCHAR(6) NOT NULL,
  `interest` ENUM('service_updates', 'callback', 'location_updates') NOT NULL,
  `consentVersion` VARCHAR(64) NOT NULL,
  `consentedAt` TIMESTAMP NOT NULL,
  `withdrawTokenHash` VARCHAR(64) NOT NULL,
  `userEmailStatus` ENUM('pending', 'sent', 'failed') NOT NULL DEFAULT 'pending',
  `adminEmailStatus` ENUM('pending', 'sent', 'failed') NOT NULL DEFAULT 'pending',
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `avira_waitlist_email_uq` (`emailCanonical`),
  UNIQUE KEY `avira_waitlist_withdraw_uq` (`withdrawTokenHash`),
  KEY `avira_waitlist_created_idx` (`createdAt`),
  KEY `avira_waitlist_email_status_idx` (`userEmailStatus`, `adminEmailStatus`)
);

CREATE TABLE `avira_waitlist_consent_records` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `leadId` INT NOT NULL,
  `consentVersion` VARCHAR(64) NOT NULL,
  `consentText` VARCHAR(1200) NOT NULL,
  `status` ENUM('granted', 'withdrawn') NOT NULL,
  `occurredAt` TIMESTAMP NOT NULL,
  PRIMARY KEY (`id`),
  KEY `avira_waitlist_consent_lead_idx` (`leadId`, `occurredAt`),
  CONSTRAINT `avira_waitlist_consent_lead_fk` FOREIGN KEY (`leadId`) REFERENCES `avira_waitlist_leads` (`id`) ON DELETE CASCADE
);

UPDATE `users` SET `sessionVersion` = `sessionVersion` + 1 WHERE `role` = 'admin';
