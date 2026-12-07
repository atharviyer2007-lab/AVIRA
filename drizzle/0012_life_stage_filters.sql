ALTER TABLE `avira_catalogue_tests` ADD `lifeStage` varchar(255) NULL;
--> statement-breakpoint
ALTER TABLE `avira_health_packages` ADD `lifeStage` varchar(255) NULL;
--> statement-breakpoint
UPDATE `avira_catalogue_tests` SET `lifeStage` = 'Pregnancy and planning' WHERE `slug` IN ('thyroid-stimulating-hormone', 'thyroid-antibodies', 'hemoglobin', 'ferritin', 'folate', 'blood-group-rh', 'fasting-glucose', 'oral-glucose-tolerance');
--> statement-breakpoint
UPDATE `avira_catalogue_tests` SET `lifeStage` = '40s+,Menopause' WHERE `slug` IN ('vitamin-d-25-hydroxy', 'luteinizing-hormone', 'follicle-stimulating-hormone', 'estradiol', 'anti-mullerian-hormone');
--> statement-breakpoint
UPDATE `avira_catalogue_tests` SET `lifeStage` = 'Pregnancy and planning' WHERE `slug` IN ('progesterone', 'urine-pregnancy-test', 'serum-beta-hcg', 'urinalysis');
--> statement-breakpoint
UPDATE `avira_health_packages` SET `lifeStage` = 'Pregnancy and planning' WHERE `slug` IN ('planning-a-family-overview', 'pregnancy-hormone-test-overview', 'antenatal-first-visit-overview');
--> statement-breakpoint
UPDATE `avira_health_packages` SET `lifeStage` = '40s+,Menopause' WHERE `slug` IN ('menopause-hormone-overview', 'midlife-bone-heart-overview');
