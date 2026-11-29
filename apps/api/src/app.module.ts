import { Module } from "@nestjs/common";
import { DatabaseService } from "./core/database/database.service.js";
import { HealthController } from "./core/health/health.controller.js";

import { AuthController } from "./core/auth/auth.controller.js";
import { PanelAccess } from "./core/auth/panel-access.service.js";
import { AuthService } from "./core/auth/auth.service.js";

import { InventoryAccess } from "./modules/automotive/inventory/access.js";
import { InventoryCatalog } from "./modules/automotive/inventory/catalog.js";
import { AdminInventoryController, PublicInventoryController } from "./modules/automotive/inventory/controller.js";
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

import { Inquiries } from './modules/martial-arts/inquiries/service.js';
import { AdminInquiriesController, PublicInquiriesController } from './modules/martial-arts/inquiries/controller.js';

import { SchoolMedia } from './modules/martial-arts/media/service.js';
import { AdminSchoolMediaController, PublicSchoolMediaController } from './modules/martial-arts/media/controller.js';

import { SchoolDashboard } from './modules/martial-arts/dashboard/service.js';
import { SchoolDashboardController } from './modules/martial-arts/dashboard/controller.js';

@Module({
  controllers: [SchoolDashboardController, AdminSchoolMediaController, PublicSchoolMediaController, AdminInquiriesController, PublicInquiriesController, FinanceController, ProgressionController, AttendanceController, EnrollmentsController, ClassesController, StudentsController, AdminSchoolContentController, PublicSchoolContentController, HealthController, AuthController, AdminInventoryController, PublicInventoryController, AdminVehicleMediaController, PublicVehicleMediaController, AdminVehicleSocialLinksController, AdminAutomotiveContactsController, PublicAutomotiveContactsController],
  providers: [SchoolDashboard, SchoolMedia, Inquiries, Finance, FamilyDiscounts, Progression, Attendance, Enrollments, Classes, Students, SchoolAccess, SchoolContent, DatabaseService, AuthService, PanelAccess, InventoryAccess, InventoryCatalog, Vehicles, VehicleMediaRepository, VehicleMedia, ImageProcessing, VehicleSocialLinks, AutomotiveContacts],
})
export class AppModule {}
