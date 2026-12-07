CREATE TABLE `avira_admin_totp_factors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`secretCiphertext` varchar(512) NOT NULL,
	`enabledAt` timestamp,
	`pendingExpiresAt` timestamp,
	`lastCounter` int NOT NULL DEFAULT -1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_admin_totp_factors_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_admin_totp_user_uq` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `avira_email_login_codes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`codeHash` varchar(64) NOT NULL,
	`attempts` int NOT NULL DEFAULT 0,
	`expiresAt` timestamp NOT NULL,
	`usedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_email_login_codes_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_email_login_codes_hash_uq` UNIQUE(`codeHash`)
);
--> statement-breakpoint
CREATE TABLE `avira_waitlist_consent_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`consentVersion` varchar(64) NOT NULL,
	`consentText` varchar(1200) NOT NULL,
	`status` enum('granted','withdrawn') NOT NULL,
	`occurredAt` timestamp NOT NULL,
	CONSTRAINT `avira_waitlist_consent_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_waitlist_leads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`email` varchar(320) NOT NULL,
	`emailCanonical` varchar(320) NOT NULL,
	`postalCode` varchar(6) NOT NULL,
	`interest` enum('service_updates','callback','location_updates') NOT NULL,
	`consentVersion` varchar(64) NOT NULL,
	`consentedAt` timestamp NOT NULL,
	`withdrawTokenHash` varchar(64) NOT NULL,
	`userEmailStatus` enum('pending','sent','failed') NOT NULL DEFAULT 'pending',
	`adminEmailStatus` enum('pending','sent','failed') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_waitlist_leads_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_waitlist_email_uq` UNIQUE(`emailCanonical`),
	CONSTRAINT `avira_waitlist_withdraw_uq` UNIQUE(`withdrawTokenHash`)
);
--> statement-breakpoint
ALTER TABLE `avira_admin_totp_factors` ADD CONSTRAINT `avira_admin_totp_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_email_login_codes` ADD CONSTRAINT `avira_email_login_codes_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_waitlist_consent_records` ADD CONSTRAINT `avira_waitlist_consent_lead_fk` FOREIGN KEY (`leadId`) REFERENCES `avira_waitlist_leads`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_email_login_codes_user_idx` ON `avira_email_login_codes` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_email_login_codes_exp_idx` ON `avira_email_login_codes` (`expiresAt`);--> statement-breakpoint
CREATE INDEX `avira_waitlist_consent_lead_idx` ON `avira_waitlist_consent_records` (`leadId`,`occurredAt`);--> statement-breakpoint
CREATE INDEX `avira_waitlist_created_idx` ON `avira_waitlist_leads` (`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_waitlist_email_status_idx` ON `avira_waitlist_leads` (`userEmailStatus`,`adminEmailStatus`);
--> statement-breakpoint
UPDATE `users` SET `sessionVersion` = `sessionVersion` + 1 WHERE `role` = 'admin';
