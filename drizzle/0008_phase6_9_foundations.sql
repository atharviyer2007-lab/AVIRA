CREATE TABLE `avira_consent_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`category` enum('email_service','email_marketing','privacy_notice','data_processing') NOT NULL,
	`noticeVersion` varchar(40) NOT NULL,
	`status` enum('granted','withdrawn') NOT NULL,
	`occurredAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_consent_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_notification_outbox` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('booking_confirmation','payment_status','booking_cancellation','report_ready','partner_approved','partner_rejected') NOT NULL,
	`recipientRef` varchar(160) NOT NULL,
	`payload` text NOT NULL,
	`status` enum('pending','processing','sent','failed','suppressed') NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`nextAttemptAt` timestamp NOT NULL DEFAULT (now()),
	`leaseUntil` timestamp,
	`idempotencyKey` varchar(160) NOT NULL,
	`lastErrorCode` varchar(40),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_notification_outbox_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_notify_idem_uq` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `avira_notification_preferences` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`emailServiceEnabled` boolean NOT NULL DEFAULT false,
	`emailMarketingEnabled` boolean NOT NULL DEFAULT false,
	`consentVersion` varchar(40),
	`consentedAt` timestamp,
	`withdrawnAt` timestamp,
	`unsubscribeTokenHash` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_notification_preferences_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_notify_pref_user_uq` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `avira_partner_document_reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`documentId` int NOT NULL,
	`reviewerUserId` int NOT NULL,
	`decision` enum('accepted','rejected') NOT NULL,
	`note` varchar(1000),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_partner_document_reviews_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_partner_documents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`partnerId` int NOT NULL,
	`documentType` enum('nabl_certificate','laboratory_licence','identity_document','other_credential') NOT NULL,
	`storageKey` varchar(240) NOT NULL,
	`mime` varchar(100) NOT NULL,
	`size` int NOT NULL,
	`checksum` varchar(64) NOT NULL,
	`status` enum('submitted','accepted','rejected') NOT NULL DEFAULT 'submitted',
	`reviewer` int,
	`note` varchar(1000),
	`submittedAt` timestamp NOT NULL DEFAULT (now()),
	`reviewedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_partner_documents_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_partner_doc_key_uq` UNIQUE(`storageKey`)
);
--> statement-breakpoint
CREATE TABLE `avira_privacy_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`requestType` enum('export','deletion','consent_withdrawal') NOT NULL,
	`status` enum('pending','processing','completed','rejected') NOT NULL DEFAULT 'pending',
	`noteCode` varchar(80),
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_privacy_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_private_document_access` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorUserId` int,
	`documentType` enum('report','partner_document') NOT NULL,
	`documentId` int NOT NULL,
	`action` enum('upload','download','review','delete') NOT NULL,
	`result` enum('allowed','denied','failed') NOT NULL,
	`requestId` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_private_document_access_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_reports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bookingId` int NOT NULL,
	`userId` int NOT NULL,
	`storageKey` varchar(240) NOT NULL,
	`mime` varchar(100) NOT NULL,
	`size` int NOT NULL,
	`checksum` varchar(64) NOT NULL,
	`uploadedBy` int NOT NULL,
	`status` enum('quarantined','clean','rejected','deletion_pending','deleted') NOT NULL DEFAULT 'quarantined',
	`legalHold` boolean NOT NULL DEFAULT false,
	`retainUntil` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_report_key_uq` UNIQUE(`storageKey`)
);
--> statement-breakpoint
ALTER TABLE `avira_consent_records` ADD CONSTRAINT `avira_consent_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_notification_preferences` ADD CONSTRAINT `avira_notify_pref_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_document_reviews` ADD CONSTRAINT `avira_partner_doc_review_doc_fk` FOREIGN KEY (`documentId`) REFERENCES `avira_partner_documents`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_document_reviews` ADD CONSTRAINT `avira_partner_doc_review_user_fk` FOREIGN KEY (`reviewerUserId`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_documents` ADD CONSTRAINT `avira_partner_doc_owner_fk` FOREIGN KEY (`partnerId`) REFERENCES `avira_partner_applications`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_documents` ADD CONSTRAINT `avira_partner_doc_reviewer_fk` FOREIGN KEY (`reviewer`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_privacy_requests` ADD CONSTRAINT `avira_privacy_req_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_private_document_access` ADD CONSTRAINT `avira_doc_access_user_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_reports` ADD CONSTRAINT `avira_report_booking_fk` FOREIGN KEY (`bookingId`) REFERENCES `avira_bookings`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_reports` ADD CONSTRAINT `avira_report_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_reports` ADD CONSTRAINT `avira_report_uploader_fk` FOREIGN KEY (`uploadedBy`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_consent_user_idx` ON `avira_consent_records` (`userId`,`category`,`occurredAt`);--> statement-breakpoint
CREATE INDEX `avira_notify_due_idx` ON `avira_notification_outbox` (`status`,`nextAttemptAt`);--> statement-breakpoint
CREATE INDEX `avira_notify_recipient_idx` ON `avira_notification_outbox` (`recipientRef`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_partner_doc_review_idx` ON `avira_partner_document_reviews` (`documentId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_partner_doc_queue_idx` ON `avira_partner_documents` (`status`,`submittedAt`);--> statement-breakpoint
CREATE INDEX `avira_partner_doc_owner_idx` ON `avira_partner_documents` (`partnerId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_privacy_req_user_idx` ON `avira_privacy_requests` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_privacy_req_due_idx` ON `avira_privacy_requests` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_doc_access_doc_idx` ON `avira_private_document_access` (`documentType`,`documentId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_doc_access_actor_idx` ON `avira_private_document_access` (`actorUserId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_report_booking_idx` ON `avira_reports` (`bookingId`,`status`);--> statement-breakpoint
CREATE INDEX `avira_report_retention_idx` ON `avira_reports` (`status`,`retainUntil`);