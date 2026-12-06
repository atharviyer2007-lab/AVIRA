CREATE TABLE `avira_booking_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bookingId` int NOT NULL,
	`fromStatus` varchar(30),
	`toStatus` varchar(30) NOT NULL,
	`actorType` enum('user','admin','system') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_booking_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_bookings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`labId` int NOT NULL,
	`labLocationId` int NOT NULL,
	`labTestId` int,
	`testSlug` varchar(120) NOT NULL,
	`slotId` int NOT NULL,
	`addressId` int,
	`status` enum('requested','slot_reserved','payment_pending','confirmed','sample_collected','report_ready','cancelled','failed','expired') NOT NULL DEFAULT 'requested',
	`priceInrSnapshot` decimal(10,2) NOT NULL,
	`priceSource` varchar(300) NOT NULL,
	`priceVerifiedAt` timestamp NOT NULL,
	`idempotencyKey` varchar(120) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`slotReleasedAt` timestamp,
	`cancelledAt` timestamp,
	`cancelReason` varchar(80),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_bookings_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_bookings_user_key_uq` UNIQUE(`userId`,`idempotencyKey`)
);
--> statement-breakpoint
ALTER TABLE `avira_booking_events` ADD CONSTRAINT `avira_booking_events_booking_fk` FOREIGN KEY (`bookingId`) REFERENCES `avira_bookings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_bookings` ADD CONSTRAINT `avira_bookings_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_bookings` ADD CONSTRAINT `avira_bookings_lab_fk` FOREIGN KEY (`labId`) REFERENCES `avira_labs`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_bookings` ADD CONSTRAINT `avira_bookings_location_fk` FOREIGN KEY (`labLocationId`) REFERENCES `avira_lab_locations`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_bookings` ADD CONSTRAINT `avira_bookings_test_fk` FOREIGN KEY (`labTestId`) REFERENCES `avira_lab_tests`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_bookings` ADD CONSTRAINT `avira_bookings_slot_fk` FOREIGN KEY (`slotId`) REFERENCES `avira_lab_slots`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_bookings` ADD CONSTRAINT `avira_bookings_address_fk` FOREIGN KEY (`addressId`) REFERENCES `customer_addresses`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_booking_events_booking_idx` ON `avira_booking_events` (`bookingId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_bookings_user_status_idx` ON `avira_bookings` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `avira_bookings_expiry_idx` ON `avira_bookings` (`status`,`expiresAt`);