import { AchievementsPage } from "./achievements";
import { SchoolEventsPage } from "./events";
import { SchoolCertificatesPage } from "./certificates";
import { AcademicAssessmentsPage } from "./academic-assessments";
import { StoreOverview } from "./store-overview";
import { StoreProducts } from "./store-products";
import { StoreCategories } from "./store-categories";
import { StoreInventory } from "./store-inventory";
import { StoreOrders } from "./store-orders";
import { StoreCounter } from "./store-counter";
import { StoreSalesList, StoreSaleReceipt } from "./store-sales";
import { SchoolBack } from "./school-ui";
import {Route,Routes} from 'react-router-dom';
import {Feedback} from '../../components/ui';
import {type Identity,type Organization} from '../../lib/auth-api';
import {InquiryList,InquiryDetail} from './inquiries';
import {GalleryPage} from './gallery';
import {Dashboard} from './dashboard';
import {FinanceList,FinanceDetail,FinanceReport} from './finance';
import {PlansPage} from './plans';
import {ClassesPage} from './classes';
import {EnrollmentsPage} from './enrollments';
import {AttendancePage} from './attendance';
import {StudentsPage} from './students';
import {StudentImportPage} from './students-import';
import {StudentRegistrationsPage} from './students-registrations';
import {ProgressionPage,ExamsPage} from './progression';
import {ContentManager} from './content-manager';

import { SettingsPage } from "./settings";
import { CrossPromotionSettings, VideoManager } from "../video-manager";
import { PortalAccessPage } from "./portal-access";
import { AnnouncementsPage } from "./announcements";
import { TrainingLibraryPage } from "./training-library";
import { TrainingRoutinesPage } from "./training-routines";

export function SchoolRoutes({user,organization}:{user:Identity;organization:Organization|null}){const denied=<Feedback title="Acesso negado" error/>;if(!organization||organization.kind!=='martial_arts')return denied;const can=(name:string)=>organization.permissions.includes('martial_arts.'+name);return <Routes><Route path="certificates" element={can("certificates.read")?<SchoolCertificatesPage org={organization} user={user} canManage={can("certificates.manage")}/>:denied}/><Route path="events" element={can("events.read")?<SchoolEventsPage org={organization} user={user}/>:denied}/><Route path="achievements" element={can("graduation.manage")?<AchievementsPage org={organization} user={user}/>:denied}/><Route path="academic-assessments" element={can("graduation.manage")?<AcademicAssessmentsPage org={organization} user={user}/>:denied}/><Route path="portal-access" element={can("portal.manage")?<PortalAccessPage org={organization} user={user}/>:denied}/><Route path="announcements" element={can("portal.manage")?<AnnouncementsPage org={organization} user={user}/>:denied}/><Route path="training-library" element={can("content.manage")?<TrainingLibraryPage org={organization} user={user}/>:denied}/><Route path="training-routines" element={can("content.manage")?<TrainingRoutinesPage org={organization} user={user}/>:denied}/><Route index element={<Dashboard org={organization} user={user}/>}/><Route path="settings" element={can('settings.read')?<SettingsPage org={organization} user={user}/>:denied}/><Route path="disciplines" element={can('disciplines.read')?<ContentManager org={organization} user={user} kind="disciplines"/>:denied}/><Route path="instructors" element={can('instructors.read')?<ContentManager org={organization} user={user} kind="instructors"/>:denied}/><Route path="students" element={can('students.read')&&can('guardians.read')?<StudentsPage org={organization} user={user}/>:denied}/><Route path="students/import" element={can('students.manage')&&can('students.read')?<StudentImportPage org={organization} user={user}/>:denied}/><Route path="students/registrations" element={can('students.read')?<StudentRegistrationsPage org={organization} user={user}/>:denied}/><Route path="students/:studentId" element={can('students.read')&&can('guardians.read')?<StudentsPage org={organization} user={user}/>:denied}/><Route path="classes" element={can('classes.read')?<ClassesPage org={organization} user={user}/>:denied}/><Route path="classes/:classId" element={can('classes.read')?<ClassesPage org={organization} user={user}/>:denied}/><Route path="enrollments" element={can('enrollments.read')?<EnrollmentsPage org={organization} user={user}/>:denied}/><Route path="attendance" element={can('attendance.read')||can('attendance.assigned.read')?<AttendancePage org={organization} user={user}/>:denied}/><Route path="graduation" element={can('graduation.read')?<ProgressionPage org={organization} user={user}/>:denied}/><Route path="exams" element={can('exams.read')?<ExamsPage org={organization} user={user}/>:denied}/><Route path="plans" element={can('plans.read')?<PlansPage org={organization} user={user}/>:denied}/><Route path="finance" element={can('charges.read')?<FinanceList org={organization} user={user}/>:denied}/><Route path="finance/:id" element={can('charges.read')&&can('payments.read')?<FinanceDetail org={organization} user={user}/>:denied}/><Route path="reports" element={can('reports.read')?<FinanceReport org={organization} user={user}/>:denied}/><Route path="gallery" element={can('content.read')?<GalleryPage org={organization} user={user}/>:denied}/><Route path="videos" element={can('content.read')||can('content.manage')?<VideoManager business="martial-arts" organization={organization} user={user} canManage={can('content.manage')}/>:denied}/><Route path="cross-promotion" element={can('settings.read')||can('settings.manage')?<CrossPromotionSettings business="martial-arts" organization={organization} user={user} canManage={can('settings.manage')}/>:denied}/><Route path="inquiries" element={can('inquiries.read')?<InquiryList org={organization} user={user}/>:denied}/><Route path="inquiries/:id" element={can('inquiries.read')?<InquiryDetail org={organization} user={user}/>:denied}/><Route path="store" element={<StoreOverview org={organization} user={user}/>}/><Route path="store/products" element={(can("store.products.read")||can("store.products.manage"))?<StoreProducts key={organization.id} org={organization} user={user}/>:denied}/><Route path="store/categories" element={can("store.products.read")?<StoreCategories key={organization.id} org={organization} user={user}/>:denied}/><Route path="store/inventory" element={can("store.inventory.read")?<StoreInventory key={organization.id} org={organization} user={user}/>:denied}/><Route path="store/orders" element={can("store.orders.read")?<StoreOrders key={organization.id} org={organization} user={user}/>:denied}/><Route path="store/sales" element={can("store.sales.read")?<StoreSalesList org={organization} user={user}/>:denied}/><Route path="store/sales/new" element={can("store.sales.read")&&can("store.sales.manage")&&can("store.inventory.read")&&can("store.payments.record")?<StoreCounter key={organization.id} org={organization} user={user}/>:denied}/><Route path="store/sales/:id" element={can("store.sales.read")?<StoreSaleReceipt org={organization} user={user}/>:denied}/><Route path="*" element={<Feedback title="Funcionalidade em desenvolvimento"><SchoolBack to="/martial-arts">Voltar à escola</SchoolBack></Feedback>}/></Routes>}
