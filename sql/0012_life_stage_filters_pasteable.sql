ALTER TABLE `avira_catalogue_tests` ADD `lifeStage` varchar(255) NULL;
ALTER TABLE `avira_health_packages` ADD `lifeStage` varchar(255) NULL;

UPDATE `avira_catalogue_tests` SET `lifeStage` = 'Pregnancy and planning' WHERE `slug` IN ('thyroid-stimulating-hormone', 'thyroid-antibodies', 'hemoglobin', 'ferritin', 'folate', 'blood-group-rh', 'fasting-glucose', 'oral-glucose-tolerance');
UPDATE `avira_catalogue_tests` SET `lifeStage` = '40s+,Menopause' WHERE `slug` IN ('vitamin-d-25-hydroxy', 'luteinizing-hormone', 'follicle-stimulating-hormone', 'estradiol', 'anti-mullerian-hormone');
UPDATE `avira_catalogue_tests` SET `lifeStage` = 'Pregnancy and planning' WHERE `slug` IN ('progesterone', 'urine-pregnancy-test', 'serum-beta-hcg', 'urinalysis');
UPDATE `avira_health_packages` SET `lifeStage` = 'Pregnancy and planning' WHERE `slug` IN ('planning-a-family-overview', 'pregnancy-hormone-test-overview', 'antenatal-first-visit-overview');
UPDATE `avira_health_packages` SET `lifeStage` = '40s+,Menopause' WHERE `slug` IN ('menopause-hormone-overview', 'midlife-bone-heart-overview');

-- Rollback (only after confirming the columns are no longer needed; this removes the new columns and tags):
ALTER TABLE `avira_catalogue_tests` DROP COLUMN `lifeStage`;
ALTER TABLE `avira_health_packages` DROP COLUMN `lifeStage`;
