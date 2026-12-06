CREATE TABLE `avira_partner_applications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`organisationName` varchar(180) NOT NULL,
	`businessEmail` varchar(320) NOT NULL,
	`city` varchar(100) NOT NULL,
	`servicesOverview` varchar(800) NOT NULL,
	`status` enum('pending','reviewing','approved','rejected','suspended') NOT NULL DEFAULT 'pending',
	`consentedAt` timestamp NOT NULL,
	`reviewedByUserId` int,
	`reviewedAt` timestamp,
	`reviewNote` varchar(1000),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_partner_applications_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_partner_user_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `avira_partner_locations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`applicationId` int NOT NULL,
	`name` varchar(180) NOT NULL,
	`address` varchar(500) NOT NULL,
	`city` varchar(100) NOT NULL,
	`postalCode` varchar(12) NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_partner_locations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_partner_services` (
	`id` int AUTO_INCREMENT NOT NULL,
	`applicationId` int NOT NULL,
	`name` varchar(180) NOT NULL,
	`description` varchar(800) NOT NULL,
	`priceInr` decimal(10,2) NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_partner_services_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `avira_partner_applications` ADD CONSTRAINT `avira_partner_applications_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_applications` ADD CONSTRAINT `avira_partner_applications_reviewedByUserId_users_id_fk` FOREIGN KEY (`reviewedByUserId`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_locations` ADD CONSTRAINT `avira_partner_locations_app_fk` FOREIGN KEY (`applicationId`) REFERENCES `avira_partner_applications`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `avira_partner_services` ADD CONSTRAINT `avira_partner_services_app_fk` FOREIGN KEY (`applicationId`) REFERENCES `avira_partner_applications`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_partner_status_idx` ON `avira_partner_applications` (`status`);--> statement-breakpoint
CREATE INDEX `avira_partner_locations_application_idx` ON `avira_partner_locations` (`applicationId`);--> statement-breakpoint
CREATE INDEX `avira_partner_services_application_idx` ON `avira_partner_services` (`applicationId`);
