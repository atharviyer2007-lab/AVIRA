CREATE TABLE `avira_admin_audit` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorUserId` int NOT NULL,
	`action` varchar(80) NOT NULL,
	`entityType` varchar(40) NOT NULL,
	`entityId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_admin_audit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_booking_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`itemType` enum('test','package') NOT NULL,
	`itemSlug` varchar(120) NOT NULL,
	`itemName` varchar(180) NOT NULL,
	`city` varchar(100),
	`consentedAt` timestamp NOT NULL,
	`status` enum('new','reviewing','closed') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_booking_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_catalogue_tests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(120) NOT NULL,
	`name` varchar(180) NOT NULL,
	`category` varchar(80) NOT NULL,
	`description` text NOT NULL,
	`keywords` text NOT NULL,
	`isPublished` boolean NOT NULL DEFAULT true,
	`isDemo` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_catalogue_tests_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_catalogue_tests_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `avira_enquiries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kind` enum('contact','partner') NOT NULL,
	`name` varchar(160) NOT NULL,
	`email` varchar(320) NOT NULL,
	`organisation` varchar(180),
	`city` varchar(100),
	`topic` varchar(100) NOT NULL,
	`message` text NOT NULL,
	`consentedAt` timestamp NOT NULL,
	`status` enum('new','reviewing','closed') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_enquiries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `avira_health_packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(120) NOT NULL,
	`name` varchar(180) NOT NULL,
	`category` varchar(80) NOT NULL,
	`description` text NOT NULL,
	`testSlugs` text NOT NULL,
	`isPublished` boolean NOT NULL DEFAULT true,
	`isDemo` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `avira_health_packages_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_health_packages_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
ALTER TABLE `avira_booking_requests` ADD CONSTRAINT `avira_booking_requests_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_audit_entity_idx` ON `avira_admin_audit` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `avira_booking_user_idx` ON `avira_booking_requests` (`userId`);--> statement-breakpoint
CREATE INDEX `avira_booking_status_idx` ON `avira_booking_requests` (`status`);--> statement-breakpoint
CREATE INDEX `avira_tests_published_idx` ON `avira_catalogue_tests` (`isPublished`);--> statement-breakpoint
CREATE INDEX `avira_enquiries_status_idx` ON `avira_enquiries` (`status`);--> statement-breakpoint
CREATE INDEX `avira_enquiries_created_idx` ON `avira_enquiries` (`createdAt`);--> statement-breakpoint
CREATE INDEX `avira_packages_published_idx` ON `avira_health_packages` (`isPublished`);