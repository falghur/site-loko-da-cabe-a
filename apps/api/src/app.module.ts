import {AttendanceWindows} from './modules/martial-arts/attendance/windows.js';
import {CurricularAssessments,CurriculumAssessmentController} from "./modules/martial-arts/academic-assessments/curricular.js";
import { Curricula, CurriculumController } from "./modules/martial-arts/training-library/curricula.js";
import { RadarDelivery } from "./modules/automotive/radar/delivery.js";
import { RadarMetaWebhook } from "./modules/automotive/radar/meta-webhook.js";
import { AdminVehicleRadarController } from "./modules/automotive/radar/admin-controller.js";
import { PublicVehicleRadarController } from "./modules/automotive/radar/controller.js";
import { AutomotiveBrandingMedia } from "./modules/automotive/contacts/branding-media.js";
import { Module } from "@nestjs/common";
import { DatabaseService } from "./core/database/database.service.js";
import { HealthController } from "./core/health/health.controller.js";
import { VideoLibrary } from "./core/video/video.service.js";
import { VideoController } from "./core/video/video.controller.js";
import { AutomotiveExpansionController } from "./modules/automotive/commercial/controller.js";
import { AutomotiveExpansion } from "./modules/automotive/commercial/expansion.js";
import { UpcomingArrivalMedia } from "./modules/automotive/commercial/arrival-media.js";

import { AuthController } from "./core/auth/auth.controller.js";
import { PanelAccess } from "./core/auth/panel-access.service.js";
import { AuthService } from "./core/auth/auth.service.js";

import { InventoryAccess } from "./modules/automotive/inventory/access.js";
import { InventoryCatalog } from "./modules/automotive/inventory/catalog.js";
import { AdminInventoryController, PublicInventoryController } from "./modules/automotive/inventory/controller.js";
import { CommercialRecords } from "./modules/automotive/commercial/records.js";
import { RecordsController } from "./modules/automotive/commercial/records-controller.js";
import { Vehicles } from "./modules/automotive/inventory/vehicles.js";

import { ImageProcessing } from "./core/media/image-processing.js";
import { AdminVehicleMediaController, PublicVehicleMediaController } from "./modules/automotive/media/controller.js";
import { VehicleMediaRepository } from "./modules/automotive/media/repository.js";
import { VehicleMedia } from "./modules/automotive/media/service.js";
import { VehicleSocialLinks } from "./modules/automotive/inventory/social-links.js";
import { AdminVehicleSocialLinksController } from "./modules/automotive/inventory/social-links-controller.js";
import { AdminAutomotiveContactsController, PublicAutomotiveContactsController } from "./modules/automotive/contacts/controller.js";
import { AutomotiveContacts } from "./modules/automotive/contacts/service.js";

import { SchoolAccess } from './modules/martial-arts/content/access.js';
import { SchoolContent } from './modules/martial-arts/content/service.js';
import { AdminSchoolContentController, PublicSchoolContentController } from './modules/martial-arts/content/controller.js';

import { Students } from './modules/martial-arts/students/service.js';
import { StudentsController } from './modules/martial-arts/students/controller.js';
import { StudentOperationsController } from './modules/martial-arts/students/operations.controller.js';
import { StudentImports } from './modules/martial-arts/students/imports.service.js';
import { StudentBulkOperations } from './modules/martial-arts/students/bulk.service.js';
import { StudentRegistrations } from './modules/martial-arts/students/registrations.service.js';
import { PublicStudentRegistrationsController, StudentRegistrationsController } from './modules/martial-arts/students/registrations.controller.js';

import { Classes } from './modules/martial-arts/classes/service.js';
import { ClassesController } from './modules/martial-arts/classes/controller.js';

import { Enrollments } from './modules/martial-arts/enrollments/service.js';
import { EnrollmentsController } from './modules/martial-arts/enrollments/controller.js';

import { Attendance } from './modules/martial-arts/attendance/service.js';
import { AttendanceController } from './modules/martial-arts/attendance/controller.js';

import { Progression } from './modules/martial-arts/progression/service.js';
import { ProgressionController } from './modules/martial-arts/progression/controller.js';

import { Finance } from './modules/martial-arts/finance/service.js';
import { FamilyDiscounts } from './modules/martial-arts/finance/family-discounts.js';
import { FinanceController } from './modules/martial-arts/finance/controller.js';

import { StoreCatalog } from './modules/martial-arts/store/catalog.js';
import { AdminStoreCatalogController, PublicStoreCatalogController } from './modules/martial-arts/store/catalog-controller.js';
import { OrderSubmission } from './modules/martial-arts/store/order-submission.js';
import { OrderReservations } from './modules/martial-arts/store/order-reservations.js';
import { AdminStoreOrdersController, PublicStoreOrdersController } from './modules/martial-arts/store/order-controller.js';
import { StoreSales } from './modules/martial-arts/store/sales.js';
import { AdminStoreSalesController } from './modules/martial-arts/store/sales-controller.js';
import { StoreMedia } from './modules/martial-arts/store/media.js';
import { AdminStoreMediaController, PublicStoreMediaController } from './modules/martial-arts/store/media-controller.js';
import { StoreInventory } from './modules/martial-arts/store/inventory.js';
import { AdminStoreInventoryController } from './modules/martial-arts/store/controller.js';
import { Assessments } from './modules/martial-arts/assessments/service.js';
import { AdminAssessmentsController, PublicAssessmentsController } from './modules/martial-arts/assessments/controller.js';
import { Inquiries } from './modules/martial-arts/inquiries/service.js';
import { AdminInquiriesController, PublicInquiriesController } from './modules/martial-arts/inquiries/controller.js';

import { SchoolMedia } from './modules/martial-arts/media/service.js';
import { AdminSchoolMediaController, PublicSchoolMediaController } from './modules/martial-arts/media/controller.js';

import { SchoolDashboard } from './modules/martial-arts/dashboard/service.js';
import { SchoolDashboardController } from './modules/martial-arts/dashboard/controller.js';
import { AdminPortalAccessController, PortalController, PublicStudentCardController } from './modules/martial-arts/portal/controller.js';
import { PortalAccess } from './modules/martial-arts/portal/access.service.js';
import { PortalAuth } from './modules/martial-arts/portal/auth.service.js';
import { PortalPushWorker } from './modules/martial-arts/portal/push/worker.js';
import { PortalPush } from './modules/martial-arts/portal/push/service.js';
import { PortalAnnouncements } from './modules/martial-arts/portal/announcements.service.js';
import { TrainingLibrary } from './modules/martial-arts/training-library/service.js';
import { TrainingLibraryEligibility } from './modules/martial-arts/training-library/eligibility.service.js';
import { AdminTrainingLibraryController } from './modules/martial-arts/training-library/controller.js';
import { AdminTrainingRoutinesController } from './modules/martial-arts/training-library/routines.controller.js';
import { TrainingRoutines } from './modules/martial-arts/training-library/routines.service.js';

import { AcademicAssessments } from './modules/martial-arts/academic-assessments/service.js';
import { AcademicAssessmentsController } from './modules/martial-arts/academic-assessments/controller.js';
import { Achievements } from './modules/martial-arts/achievements/service.js';
import { AchievementsController } from './modules/martial-arts/achievements/controller.js';
import { AdminSchoolEventsController, PublicSchoolEventsController, PortalSchoolEventsController } from './modules/martial-arts/events/controller.js';
import { SchoolEvents } from './modules/martial-arts/events/service.js';
import { AdminSchoolCertificatesController, PortalSchoolCertificatesController, PublicSchoolCertificatesController } from './modules/martial-arts/certificates/controller.js';
import { SchoolCertificates } from './modules/martial-arts/certificates/service.js';

@Module({
  controllers: [RecordsController,CurriculumAssessmentController,CurriculumController, RadarMetaWebhook, AdminVehicleRadarController, PublicVehicleRadarController, AdminSchoolCertificatesController, PortalSchoolCertificatesController, PublicSchoolCertificatesController, AdminSchoolEventsController, PublicSchoolEventsController, PortalSchoolEventsController, AchievementsController, AcademicAssessmentsController, AutomotiveExpansionController, VideoController, AdminPortalAccessController, PortalController, PublicStudentCardController, AdminTrainingLibraryController, AdminTrainingRoutinesController, AdminAssessmentsController, PublicAssessmentsController, AdminStoreMediaController, PublicStoreMediaController, AdminStoreSalesController, PublicStoreOrdersController, PublicStoreCatalogController, AdminStoreOrdersController, AdminStoreCatalogController, AdminStoreInventoryController, SchoolDashboardController, AdminSchoolMediaController, PublicSchoolMediaController, AdminInquiriesController, PublicInquiriesController, StudentRegistrationsController, PublicStudentRegistrationsController, FinanceController, ProgressionController, AttendanceController, EnrollmentsController, ClassesController, StudentsController, StudentOperationsController, AdminSchoolContentController, PublicSchoolContentController, HealthController, AuthController, AdminInventoryController, PublicInventoryController, AdminVehicleMediaController, PublicVehicleMediaController, AdminVehicleSocialLinksController, AdminAutomotiveContactsController, PublicAutomotiveContactsController],
  providers: [AttendanceWindows,CommercialRecords,CurricularAssessments,Curricula, RadarDelivery, SchoolCertificates, SchoolEvents, Achievements, AcademicAssessments, PortalAuth, PortalAnnouncements, PortalPush, PortalPushWorker, PortalAccess, TrainingLibrary, TrainingLibraryEligibility, TrainingRoutines, UpcomingArrivalMedia, AutomotiveExpansion, VideoLibrary, AutomotiveBrandingMedia, Assessments, StoreMedia, StoreSales, OrderSubmission, OrderReservations, StoreCatalog, StoreInventory, SchoolDashboard, SchoolMedia, Inquiries, StudentRegistrations, Finance, FamilyDiscounts, Progression, Attendance, Enrollments, Classes, Students, StudentImports, StudentBulkOperations, SchoolAccess, SchoolContent, DatabaseService, AuthService, PanelAccess, InventoryAccess, InventoryCatalog, Vehicles, VehicleMediaRepository, VehicleMedia, ImageProcessing, VehicleSocialLinks, AutomotiveContacts],
})
export class AppModule {}
