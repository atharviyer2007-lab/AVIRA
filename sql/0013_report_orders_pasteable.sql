-- Manual UPI report purchases (admin uploads PDF -> customer pays by UPI and submits UTR -> admin approves).
-- Paste into TiDB SQL Editor on your database (usually `test`). Safe to run once; skip if tables already exist.

CREATE TABLE `avira_report_orders` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `fileName` VARCHAR(180) NOT NULL,
  `fileSize` INT NOT NULL,
  `amountMinor` INT NOT NULL,
  `status` ENUM('awaiting_payment','pending_review','paid','rejected') NOT NULL DEFAULT 'awaiting_payment',
  `utr` VARCHAR(40) NULL,
  `utrSubmittedAt` TIMESTAMP NULL,
  `reviewedByUserId` INT NULL,
  `reviewedAt` TIMESTAMP NULL,
  `reviewNote` VARCHAR(500) NULL,
  `createdByUserId` INT NOT NULL,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `avira_report_orders_utr_uq` (`utr`),
  KEY `avira_report_orders_user_idx` (`userId`, `createdAt`),
  KEY `avira_report_orders_status_idx` (`status`, `createdAt`),
  CONSTRAINT `avira_report_orders_user_fk` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE
);

CREATE TABLE `avira_report_order_files` (
  `orderId` INT NOT NULL,
  `content` LONGBLOB NOT NULL,
  `sha256` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`orderId`),
  CONSTRAINT `avira_report_order_files_order_fk` FOREIGN KEY (`orderId`) REFERENCES `avira_report_orders` (`id`) ON DELETE CASCADE
);
