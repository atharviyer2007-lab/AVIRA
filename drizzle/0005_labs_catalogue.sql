CREATE TABLE `avira_lab_locations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`labId` int NOT NULL,
	`name` varchar(180) NOT NULL,
	`address` varchar(500) NOT NULL,
	`city` varchar(100) NOT NULL,
	`postalCode` varchar(6) NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_lab_locations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_lab_slots` (
	`id` int AUTO_INCREMENT NOT NULL,
	`labLocationId` int NOT NULL,
	`startsAt` timestamp NOT NULL,
	`endsAt` timestamp NOT NULL,
	`capacity` int NOT NULL,
	`reservedCount` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_lab_slots_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_lab_slots_loc_time_uq` UNIQUE(`labLocationId`,`startsAt`)
);
--> statement-breakpoint
CREATE TABLE `avira_lab_tests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`labId` int NOT NULL,
	`testSlug` varchar(120) NOT NULL,
	`priceInr` decimal(10,2),
	`currency` varchar(3) NOT NULL DEFAULT 'INR',
	`source` varchar(300),
	`lastVerifiedAt` timestamp,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_lab_tests_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_lab_tests_lab_slug_uq` UNIQUE(`labId`,`testSlug`)
);
--> statement-breakpoint
CREATE TABLE `avira_labs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(180) NOT NULL,
	`city` varchar(100) NOT NULL,
	`status` enum('pending','approved','suspended') NOT NULL DEFAULT 'pending',
	`accreditationText` varchar(500),
	`accreditationVerifiedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_labs_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_labs_name_city_uq` UNIQUE(`name`,`city`)
);
--> statement-breakpoint
ALTER TABLE `avira_lab_locations` ADD CONSTRAINT `avira_lab_locations_lab_fk` FOREIGN KEY (`labId`) REFERENCES `avira_labs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_lab_slots` ADD CONSTRAINT `avira_lab_slots_location_fk` FOREIGN KEY (`labLocationId`) REFERENCES `avira_lab_locations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_lab_tests` ADD CONSTRAINT `avira_lab_tests_lab_fk` FOREIGN KEY (`labId`) REFERENCES `avira_labs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_lab_locations_lab_idx` ON `avira_lab_locations` (`labId`);--> statement-breakpoint
CREATE INDEX `avira_lab_locations_city_idx` ON `avira_lab_locations` (`city`,`isActive`);--> statement-breakpoint
CREATE INDEX `avira_lab_slots_location_time_idx` ON `avira_lab_slots` (`labLocationId`,`startsAt`);--> statement-breakpoint
CREATE INDEX `avira_lab_tests_slug_idx` ON `avira_lab_tests` (`testSlug`,`isActive`);--> statement-breakpoint
CREATE INDEX `avira_lab_tests_fresh_idx` ON `avira_lab_tests` (`lastVerifiedAt`,`isActive`);--> statement-breakpoint
CREATE INDEX `avira_labs_status_city_idx` ON `avira_labs` (`status`,`city`);