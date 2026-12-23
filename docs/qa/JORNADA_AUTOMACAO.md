# Evidências locais · recuperação de avisos

Saída selecionada dos testes com dados sintéticos. K representa Krav Maga e F representa Kung Fu. Os totais de cada aluno têm escopo próprio. O campo historicalNotices inclui os outros dependentes da conta. Os vetores de frequência apresentam presenças, chamadas e percentual.

## Antes da correção

```text
AUT-10-first {"keys":["month:2028-09:K","year:2027"],"summariesK":20,"summariesF":6,"years":2,"historicalNotices":2}
AUT-10-noPrior {"added":["month:2028-10:K"],"octReports":2,"novemberEmpty":true,"octF":[1,1,100]}
AUT-annual-baseline {"years":["2028"],"keys":[]}
AUT-200-baseline {"rows":200,"hasLast":false,"markOld":404}
```

## Viradas, histórico e autorizações

```text
CLOCK { localtime_: '2027-12-31 23:54:09', ts: 2028-01-01T03:54:09.322Z }
pre {"gradeDays":364,"last":"2027-11","prior":["2026"],"enrollments":2,"awards":1}
CLOCK { localtime_: '2028-01-01 00:01:59', ts: 2028-01-01T04:01:59.492Z }
AUT-01/02/03/04 {"requests":["me","dependents","academic","schedule","achievements","events","financial","notifications","dependent"],"added":["month:2027-12:F","month:2027-12:K","year:2027"],"inHome":3}
AUT-04-dom {"links":["2027-12","2027","2027-12"]}
COR-22 {"monthly":true,"yearly":true}
AUT-08 {"km":[1,2,50],"kungFu":[1,1,100],"annualK":[12,13,92.31],"annualF":[2,2,100],"total":[14,15,93.33],"monthsK":12}
AUT-12 {"days":[364,365],"calls":[13,14],"sameRecords":true}
AUT-05 {"concurrent":4,"rows":6,"read":3}
AUT-06 {"audit":[{"previous_status":"absent","new_status":"late","revision":2}],"month":[2,2,100],"year":[15,15,100],"sameNotices":true}
AUT-07 {"reportsEqual":true,"readState":true}
AUT-09 {"before":10,"students":2,"after":4,"stats":[[15,15,100],[0,1,0]],"denied":403,"deniedRead":404}
CLOCK { localtime_: '2028-01-31 23:57:09', ts: 2028-02-01T03:57:09.859Z }
CLOCK { localtime_: '2028-02-01 00:00:59', ts: 2028-02-01T04:00:59.467Z }
AUT-01/11 {"added":["month:2028-01:K"],"newMonth":[1,1,100],"before":[["Antes","2027-12-31"]],"after":[["Depois","2028-01-01"]],"snapshot":true}
CLOCK { localtime_: '2028-10-02 11:59:59', ts: 2028-10-02T15:59:59.198Z }
AUT-10-return {"gapMonths":8,"catchup":["month:2028-02:K","month:2028-03:K","month:2028-04:K","month:2028-05:F","month:2028-07:K","month:2028-08:K","month:2028-09:K"],"retained":["2028-09","2028-08","2028-07","2028-04","2028-03","2028-02","2028-01","2027-12","2027-11","2027-10","2027-09","2027-08","2027-07","2027-06","2027-05","2027-04","2027-03","2027-02","2027-01","2026-01"],"other":["2028-05","2027-12","2027-03","2027-02","2027-01","2026-08"],"years":["2027","2026"],"visible":7}
AUT-10-first {"keys":["month:2028-05:F","month:2028-09:K","year:2027"],"summariesK":20,"summariesF":6,"years":2,"historicalNotices":4}
AUT-10-noCall {"stats":[0,0,null],"events":["Conquista"]}
CLOCK { localtime_: '2028-12-02 13:59:59', ts: 2028-12-02T17:59:59.363Z }
COR-04 {"freshKeys":["month:2028-09:K","month:2028-10:F","month:2028-10:K"]}
COR-16 {"parents":2,"independent":true,"foreignRead":404}
AUT-10-noPrior {"added":["month:2028-10:F","month:2028-10:K"],"octReports":2,"novemberEmpty":true,"octF":[1,1,100]}
AUT-10-withPrior {"added":["month:2028-10:F","month:2028-10:K"]}
CLOCK { localtime_: '2030-02-01 11:59:59', ts: 2030-02-01T15:59:59.171Z }
COR-08/15 {"recovered":["month:2028-05:F","month:2028-09:K","month:2028-10:F","month:2028-10:K","month:2028-11:K","month:2029-02:K","year:2027","year:2028","year:2029"]}
AUT-annual-baseline {"years":["2028"],"keys":["month:2028-12:K","year:2028"]}
COR-10-home {"recent":3}
COR-10 {"total":252,"first":200,"second":52,"unique":235,"oldRead":true,"allRead":true}
```

## Concorrência e compatibilidade

```text
PASS COR-11/12/14/20 rollback, six concurrent retries and legacy read preserved
PASS COR-15/23 missing period recovered after interrupted catch-up
PASS COR-19 same student and recipient IDs in two organizations, foreign cursor and read denied
PASS COR-18 revocation, separate grant and conservative initialization
PASS AUT-10/COR-04/06/09 both October summaries and first annual after empty periods
```

## Regressão PostgreSQL

```text
PASS progression
PASS attendance
PASS enrollments
PASS assessments
PASS finance
PASS finance-concurrency
PASS dashboard
PASS store
```

## Portal

```text
235 avisos, paginação e leitura global
OK · Chromium, rotas, leitura, filtros, autorização e evidências do Portal
```

## Jornada

```text
fixtures
permissions
rules
notes
monitor
portal data
restart
export and deduplication
historical correction, return, guardian and revocation
OK · Chromium, rotas, leitura, filtros, autorização e evidências do Portal
```

## Cache e check-in

```text
OK · login, QR, escopo, CSRF, confirmação, duplicidade, evento elegível único e revogação
```

## PWA

```text
PWA Chromium: manifest, icon dimensions, portal scope, allowlisted cache and generic offline fallback passed.
```

## Testes unitários

```text
ℹ tests 33
ℹ pass 33
ℹ fail 0
ℹ tests 18
ℹ pass 18
ℹ fail 0
```

## Notificações e permissões

Execução direcionada com PORTAL_NOTIFICATIONS_ONLY=1. O primeiro campo é o código de saída do processo do teste.

```text
status=0
Portal Chromium + PostgreSQL _test: academic dashboard, finances, tuition eligibility preview, explicit missing-agreement handling, exemption grant/revocation, targeted announcements, guardian multi-dependent delivery, independent read status, scope filtering, minor financial restriction, deduplication, revoked access, cross-organization targeting, attendance, schedules, progression, IDOR, invitations, CSRF, recovery and suspension passed.
```
