CREATE TABLE `avira_auth_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`type` enum('email_verification','password_reset') NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`usedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `avira_auth_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `avira_auth_tokens_hash_uq` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `emailCanonical` varchar(320);--> statement-breakpoint
ALTER TABLE `users` ADD `passwordHash` varchar(255);--> statement-breakpoint
ALTER TABLE `users` ADD `emailVerifiedAt` timestamp;--> statement-breakpoint
ALTER TABLE `users` ADD `passwordUpdatedAt` timestamp;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_email_canonical_uq` UNIQUE(`emailCanonical`);--> statement-breakpoint
ALTER TABLE `avira_auth_tokens` ADD CONSTRAINT `avira_auth_tokens_user_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `avira_auth_tokens_user_type_idx` ON `avira_auth_tokens` (`userId`,`type`,`expiresAt`);