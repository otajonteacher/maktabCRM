import {Prisma} from '@prisma/client';
// Current outstanding issued invoices, including opening debt. Never net one
// invoice's overpayment against another invoice; amounts stay PostgreSQL NUMERIC.
export function overdueBalances(schoolId:string,asOf:string){return Prisma.sql`
 SELECT i."id",i."studentId",GREATEST(0,i."total"+COALESCE(adj.delta,0)-COALESCE(al.paid,0)) AS balance
 FROM "FinanceInvoice" i
 LEFT JOIN LATERAL(SELECT sum(o."invoiceDelta") AS delta FROM "FinanceOperation" o
   WHERE o."schoolId"=i."schoolId" AND o."invoiceId"=i."id" AND o."kind"='ADJUSTMENT' AND o."paidAt"<=${asOf}::date) adj ON TRUE
 LEFT JOIN LATERAL(SELECT sum(a."amount") AS paid FROM "FinanceAllocation" a
   JOIN "FinanceOperation" o ON o."id"=a."operationId" AND o."schoolId"=a."schoolId"
   WHERE a."schoolId"=i."schoolId" AND a."invoiceId"=i."id" AND o."paidAt"<=${asOf}::date) al ON TRUE
 WHERE i."schoolId"=${schoolId} AND i."status"='ISSUED' AND i."dueDate"<${asOf}::date
 AND EXISTS(SELECT 1 FROM "FinanceOperation" posted WHERE posted."schoolId"=i."schoolId" AND posted."invoiceId"=i."id" AND posted."kind" IN('INVOICE','OPENING') AND posted."paidAt"<=${asOf}::date)`}
