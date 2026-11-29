import { SchoolBack } from "./school-ui";
import {Link,Route,Routes} from 'react-router-dom';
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
import {ProgressionPage,ExamsPage} from './progression';
import {ContentManager} from './content-manager';

import { SettingsPage } from "./settings";

export function SchoolRoutes({user,organization}:{user:Identity;organization:Organization|null}){const denied=<Feedback title="Acesso negado" error/>;if(!organization||organization.kind!=='martial_arts')return denied;const can=(name:string)=>organization.permissions.includes('martial_arts.'+name);return <Routes><Route index element={<Dashboard org={organization} user={user}/>}/><Route path="settings" element={can('settings.read')?<SettingsPage org={organization} user={user}/>:denied}/><Route path="disciplines" element={can('disciplines.read')?<ContentManager org={organization} user={user} kind="disciplines"/>:denied}/><Route path="instructors" element={can('instructors.read')?<ContentManager org={organization} user={user} kind="instructors"/>:denied}/><Route path="students" element={can('students.read')&&can('guardians.read')?<StudentsPage org={organization} user={user}/>:denied}/><Route path="students/:studentId" element={can('students.read')&&can('guardians.read')?<StudentsPage org={organization} user={user}/>:denied}/><Route path="classes" element={can('classes.read')?<ClassesPage org={organization} user={user}/>:denied}/><Route path="classes/:classId" element={can('classes.read')?<ClassesPage org={organization} user={user}/>:denied}/><Route path="enrollments" element={can('enrollments.read')?<EnrollmentsPage org={organization} user={user}/>:denied}/><Route path="attendance" element={can('attendance.read')||can('attendance.assigned.read')?<AttendancePage org={organization} user={user}/>:denied}/><Route path="graduation" element={can('graduation.read')?<ProgressionPage org={organization} user={user}/>:denied}/><Route path="exams" element={can('exams.read')?<ExamsPage org={organization} user={user}/>:denied}/><Route path="plans" element={can('plans.read')?<PlansPage org={organization} user={user}/>:denied}/><Route path="finance" element={can('charges.read')?<FinanceList org={organization} user={user}/>:denied}/><Route path="finance/:id" element={can('charges.read')&&can('payments.read')?<FinanceDetail org={organization} user={user}/>:denied}/><Route path="reports" element={can('reports.read')?<FinanceReport org={organization} user={user}/>:denied}/><Route path="gallery" element={can('content.read')?<GalleryPage org={organization} user={user}/>:denied}/><Route path="inquiries" element={can('inquiries.read')?<InquiryList org={organization} user={user}/>:denied}/><Route path="inquiries/:id" element={can('inquiries.read')?<InquiryDetail org={organization} user={user}/>:denied}/><Route path="*" element={<Feedback title="Funcionalidade em desenvolvimento"><SchoolBack to="/martial-arts">Voltar à escola</SchoolBack></Feedback>}/></Routes>}
