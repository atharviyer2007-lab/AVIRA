CREATE TABLE `avira_payment_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentId` int,
	`provider` varchar(32) NOT NULL,
	`providerEventId` varchar(180) NOT NULL,
	`type` varchar(80) NOT NULL,
	`status` varchar(32),
	`amountMinor` int,
	`currency` varchar(3),
	`receivedAt` timestamp NOT NULL DEFAULT (now()),
	`processedAt` timestamp,
	CONSTRAINT `avira_payment_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_payment_events_provider_evt_uq` UNIQUE(`providerEventId`)
);
--> statement-breakpoint
CREATE TABLE `avira_payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bookingId` int NOT NULL,
	`userId` int NOT NULL,
	`provider` varchar(32) NOT NULL,
	`providerOrderId` varchar(160) NOT NULL,
	`providerPaymentId` varchar(160),
	`amountMinor` int NOT NULL,
	`currency` varchar(3) NOT NULL DEFAULT 'INR',
	`status` enum('created','authorized','captured','failed','refunded','partially_refunded','needs_review') NOT NULL DEFAULT 'created',
	`idempotencyKey` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_payments_idem_uq` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `avira_refunds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentId` int NOT NULL,
	`providerRefundId` varchar(160),
	`amountMinor` int NOT NULL,
	`status` enum('created','processed','failed','needs_review') NOT NULL DEFAULT 'created',
	`reasonCode` varchar(80) NOT NULL,
	`requestedByType` enum('user','admin','system') NOT NULL,
	`idempotencyKey` varchar(120) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_refunds_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_refunds_idem_uq` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
ALTER TABLE `avira_payment_events` ADD CONSTRAINT `avira_payment_events_payment_fk` FOREIGN KEY (`paymentId`) REFERENCES `avira_payments`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_payments` ADD CONSTRAINT `avira_payments_booking_fk` FOREIGN KEY (`bookingId`) REFERENCES `avira_bookings`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_payments` ADD CONSTRAINT `avira_payments_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_refunds` ADD CONSTRAINT `avira_refunds_payment_fk` FOREIGN KEY (`paymentId`) REFERENCES `avira_payments`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_payment_events_payment_idx` ON `avira_payment_events` (`paymentId`,`receivedAt`);--> statement-breakpoint
CREATE INDEX `avira_payments_booking_idx` ON `avira_payments` (`bookingId`,`status`);--> statement-breakpoint
CREATE INDEX `avira_payments_user_idx` ON `avira_payments` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_payments_review_idx` ON `avira_payments` (`status`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `avira_refunds_payment_idx` ON `avira_refunds` (`paymentId`,`createdAt`);