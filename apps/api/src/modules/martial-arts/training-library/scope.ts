import { ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import type { SchoolAccess } from "../content/access.js";
import { trainingTargetsInput } from "./service.js";

type Target = { disciplineId:string; classId:string|null };
export async function trainingScope(access:SchoolAccess,request:AuthRequest,org:string,mutation=false){
  const actor=await access.authorizeEither(request,org,["martial_arts.content.manage","martial_arts.training.assigned.manage"],mutation);
  const permissions=await access.notificationPermissions(request,org);
  const global=permissions.includes("martial_arts.content.manage");
  const assigned=global?[]:await access.assignedTrainingClasses(org,actor);
  if(!global&&!assigned.length)throw new ForbiddenException("Nenhuma turma autorizada.");
  const permits=(targets:Target[])=>global || (targets.length>0 && targets.every(t=>
    assigned.some(link=>link.disciplineId===t.disciplineId && link.classId===t.classId)));
  function check(targets:Target[]){
    if(!permits(targets))throw new ForbiddenException("Selecione apenas suas modalidades e turmas.");
  }
  function validate(body:unknown){
    if(global)return;
    const input=z.object({targets:trainingTargetsInput,instructorId:z.string().nullable().optional()}).parse(body);
    check(input.targets);
    if(input.instructorId && !assigned.some(link=>link.instructorId===input.instructorId))
      throw new ForbiddenException("Professor não autorizado.");
  }
  function restrict<T extends {disciplines:Record<string,unknown>[];graduations:Record<string,unknown>[];classes:Record<string,unknown>[]}>(options:T){
    if(!global){
      options.classes=options.classes.filter(c=>assigned.some(a=>a.classId===c.id));
      options.disciplines=options.disciplines.filter(d=>assigned.some(a=>a.disciplineId===d.id));
      options.graduations=options.graduations.filter(g=>assigned.some(a=>a.disciplineId===g.disciplineId));
    }
    return options;
  }
  return {actor,global,assigned,permits,check,validate,restrict};
}
