-- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
--
-- Host: 10.0.1.84    Database: PA3_SensorData
-- ------------------------------------------------------
-- Server version	26.10.0-u1-cloud

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Current Database: `PA3_SensorData`
--

CREATE DATABASE /*!32312 IF NOT EXISTS*/ `PA3_SensorData` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;

USE `PA3_SensorData`;

--
-- Table structure for table `pa3_Ard_DualSound`
--

DROP TABLE IF EXISTS `pa3_Ard_DualSound`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pa3_Ard_DualSound` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `recorded_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `sensor_id` enum('mic_a0','mic_a5') NOT NULL,
  `report_key` char(39) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `baseline_event` enum('Start','Change') DEFAULT NULL,
  `initial_baseline_rms_adc` decimal(8,3) NOT NULL,
  `baseline_rms_adc` decimal(8,3) NOT NULL,
  `threshold_rms_adc` decimal(8,3) NOT NULL,
  `rms_adc` decimal(8,3) NOT NULL,
  `min_rms_adc` decimal(8,3) NOT NULL,
  `max_rms_adc` decimal(8,3) NOT NULL,
  `sampled_ms` int unsigned NOT NULL,
  `above_threshold_ms` int unsigned NOT NULL,
  `near_limit_ms` int unsigned NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_report_sensor` (`report_key`,`sensor_id`),
  KEY `idx_recorded_at` (`recorded_at`),
  KEY `idx_sensor_time` (`sensor_id`,`recorded_at`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pa3_Ard_DualSound`
--

LOCK TABLES `pa3_Ard_DualSound` WRITE;
/*!40000 ALTER TABLE `pa3_Ard_DualSound` DISABLE KEYS */;
INSERT INTO `pa3_Ard_DualSound` VALUES (1,'2026-12-01 01:42:50','mic_a0','000000000000-00000000-00000000-00000001','Start',8.436,8.436,14.341,9.144,4.221,16.695,20064,903,0),(2,'2026-12-01 01:42:50','mic_a5','000000000000-00000000-00000000-00000001','Start',11.170,11.170,18.988,12.337,5.637,23.670,20064,1104,0);
/*!40000 ALTER TABLE `pa3_Ard_DualSound` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-04 22:30:03
