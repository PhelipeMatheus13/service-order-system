// (Node built‑ins)
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
// (Types)
import type {
    CreateServiceOrderInput,
    CreateServiceOrderStatusHistoryData,
    CancelServiceOrderData,
    StartDiagnosisInput,
    UpdateServiceOrderStatusData,
    CreateFindingInput,
    UpdateFindingInput,
    CompleteDiagnosisInput,
    DiagnosisRecord,
    CreateQuoteInput,
    CreateQuoteItemAndComponentsInput,
    UpdateQuoteItemAndComponentsInput,
    UpdateQuoteStatusData,
    RequestQuoteSubmissionInput,
    ApplyQuoteItemDecisionsData,
    CreatePreApprovedServiceOrderData,
    CreatePreApprovedQuoteData,
    CreatePreApprovedQuoteItemAndComponentsInput,
    CreateServiceExecutionWithItemsInput,
} from "../../../../src/modules/service-order/service-order.types.js";
// (shared / infra)
import { PrismaClient } from "../../../../src/generated/prisma/client.js";
import { setPrismaInstance } from "../../../../src/shared/config/database";
import { setupTestDatabase } from "../../../helpers/testDatabase.js";
import { ServiceOrderBuilder } from "./fixture/serviceOrderBuilder.js";
// (local modules)
import serviceOrderRepository from "../../../../src/modules/service-order/service-order.repository.js";
import { randomUUID } from "node:crypto";

describe("Service Order Repository (Integration)", () => {
    let db: Awaited<ReturnType<typeof setupTestDatabase>>;
    let prisma: PrismaClient;

    beforeAll(async () => {
        db = await setupTestDatabase();
        prisma = db.prismaClient;
        setPrismaInstance(prisma);
    });

    afterAll(async () => {
        await db.stop();
    });

    beforeEach(async () => {
        await prisma.executedItem.deleteMany();
        await prisma.serviceExecution.deleteMany();
        await prisma.outboxQuote.deleteMany();
        await prisma.finding.deleteMany();
        await prisma.diagnosis.deleteMany();
        await prisma.serviceOrderStatusHistory.deleteMany();
        await prisma.serviceOrder.deleteMany();
        await prisma.device.deleteMany();
        await prisma.customer.deleteMany();
        await prisma.user.deleteMany();
    });

    describe("Writer repository", () => {
        describe("create", () => {
            it("should insert a service order deriving customerId from the device", async () => {
                const { user, customer, device } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreateServiceOrderInput = {
                    deviceId: device.id,
                    reportedProblem: "Screen is cracked and touch is not responding.",
                    createdById: user.id,
                };

                const serviceOrderCreated = await serviceOrderRepository.create(input);

                expect(serviceOrderCreated).toBeTruthy();

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrderCreated!.id },
                });

                expect(serviceOrderFound).not.toBeNull();
                expect(serviceOrderFound?.id).toBe(serviceOrderCreated!.id);
                expect(serviceOrderFound?.deviceId).toBe(device.id);
                expect(serviceOrderFound?.customerId).toBe(customer.id);
                expect(serviceOrderFound?.reportedProblem).toBe(input.reportedProblem);
                expect(serviceOrderFound?.status).toBe("WAITING_DIAGNOSIS");
                expect(serviceOrderFound?.createdById).toBe(user.id);
                expect(serviceOrderFound?.cancelledAt).toBeNull();
                expect(serviceOrderFound?.cancelReason).toBeNull();
                expect(serviceOrderFound?.finishedAt).toBeNull();
                expect(serviceOrderFound?.createdAt).toBeTruthy();
                expect(serviceOrderFound?.updatedAt).toBeNull();
            });

            it("should return the record with camelCase fields", async () => {
                const { user, device } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreateServiceOrderInput = {
                    deviceId: device.id,
                    reportedProblem: "Battery drains too fast.",
                    createdById: user.id,
                };

                const serviceOrderCreated = await serviceOrderRepository.create(input);

                expect(serviceOrderCreated).toHaveProperty("customerId");
                expect(serviceOrderCreated).toHaveProperty("deviceId");
                expect(serviceOrderCreated).toHaveProperty("reportedProblem");
                expect(serviceOrderCreated).toHaveProperty("createdBy");
                expect(serviceOrderCreated).toHaveProperty("cancelledAt");
                expect(serviceOrderCreated).toHaveProperty("cancelReason");
                expect(serviceOrderCreated).toHaveProperty("finishedAt");
                expect(serviceOrderCreated).toHaveProperty("createdAt");
                expect(serviceOrderCreated).toHaveProperty("updatedAt");
            });

            it("should return null when the device does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreateServiceOrderInput = {
                    deviceId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    reportedProblem: "Screen is cracked.",
                    createdById: user.id,
                };

                const serviceOrderCreated = await serviceOrderRepository.create(input);

                expect(serviceOrderCreated).toBeNull();

                const count = await prisma.serviceOrder.count();
                expect(count).toBe(0);
            });

            it("should use the transaction client when provided", async () => {
                const { user, device } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreateServiceOrderInput = {
                    deviceId: device.id,
                    reportedProblem: "Screen is cracked and touch is not responding.",
                    createdById: user.id,
                };

                let serviceOrderCreatedId: string | undefined;

                await expect(
                    prisma.$transaction(async (tx) => {
                        const serviceOrderCreated = await serviceOrderRepository.create(input, tx);

                        serviceOrderCreatedId = serviceOrderCreated!.id;

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                if (serviceOrderCreatedId === undefined) {
                    throw new Error("serviceOrderCreatedId should have been defined");
                }

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrderCreatedId },
                });

                expect(serviceOrderFound).toBeNull();
            });
        });

        describe("createServiceOrderStatusHistory", () => {
            let userId: string;
            let serviceOrderId: string;

            beforeEach(async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                userId = user.id;
                serviceOrderId = serviceOrder!.id;
            });

            it("should insert a status history entry with all fields populated", async () => {
                const input: CreateServiceOrderStatusHistoryData = {
                    serviceOrderId,
                    fromStatus: "AWAITING_APPROVAL",
                    toStatus: "AWAITING_MAINTENANCE",
                    changeSource: "SYSTEM",
                    changedById: null,
                };

                const historyCreated = await serviceOrderRepository.createServiceOrderStatusHistory(input);

                expect(historyCreated).toBeTruthy();

                const historyFound = await prisma.serviceOrderStatusHistory.findUnique({
                    where: { id: historyCreated.id },
                });

                expect(historyFound).not.toBeNull();
                expect(historyFound?.id).toBe(historyCreated.id);
                expect(historyFound?.serviceOrderId).toBe(serviceOrderId);
                expect(historyFound?.fromStatus).toBe("AWAITING_APPROVAL");
                expect(historyFound?.toStatus).toBe("AWAITING_MAINTENANCE");
                expect(historyFound?.changeSource).toBe("SYSTEM");
                expect(historyFound?.changedById).toBeNull();
                expect(historyFound?.createdAt).toBeTruthy();
            });

            it("should insert a status history entry with null fromStatus (initial status)", async () => {
                const input: CreateServiceOrderStatusHistoryData = {
                    serviceOrderId,
                    fromStatus: null,
                    toStatus: "WAITING_DIAGNOSIS",
                    changeSource: "USER",
                    changedById: userId,
                };

                const historyCreated = await serviceOrderRepository.createServiceOrderStatusHistory(input);

                const historyFound = await prisma.serviceOrderStatusHistory.findUnique({
                    where: { id: historyCreated.id },
                });

                expect(historyFound).not.toBeNull();
                expect(historyFound?.fromStatus).toBeNull();
                expect(historyFound?.toStatus).toBe("WAITING_DIAGNOSIS");
                expect(historyFound?.changeSource).toBe("USER");
                expect(historyFound?.changedById).toBe(userId);
            });

            it("should use the transaction client when provided", async () => {
                const input: CreateServiceOrderStatusHistoryData = {
                    serviceOrderId,
                    fromStatus: null,
                    toStatus: "WAITING_DIAGNOSIS",
                    changeSource: "USER",
                    changedById: userId,
                };

                let historyCreatedId: string | undefined;

                await expect(
                    prisma.$transaction(async (tx) => {
                        const historyCreated = await serviceOrderRepository.createServiceOrderStatusHistory(input, tx);

                        historyCreatedId = historyCreated.id;

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                if (historyCreatedId === undefined) {
                    throw new Error("historyCreatedId should have been defined");
                }

                const historyFound = await prisma.serviceOrderStatusHistory.findUnique({
                    where: { id: historyCreatedId },
                });

                expect(historyFound).toBeNull();
            });
        });

        describe("cancelServiceOrder", () => {
            it("should cancel a service order when its status allows cancellation and return true", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const input: CancelServiceOrderData = {
                    serviceOrderId: serviceOrder!.id,
                    reason: "Customer requested cancellation.",
                };

                const cancelled = await serviceOrderRepository.cancelServiceOrder(input);

                expect(cancelled).toBe(true);

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound).not.toBeNull();
                expect(serviceOrderFound?.status).toBe("CANCELLED");
                expect(serviceOrderFound?.cancelReason).toBe(input.reason);
                expect(serviceOrderFound?.cancelledAt).toBeTruthy();
                expect(serviceOrderFound?.updatedAt).toBeTruthy();
            });

            it("should return false when the current status does not allow cancellation", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "DELIVERED" })
                    .build();

                const input: CancelServiceOrderData = {
                    serviceOrderId: serviceOrder!.id,
                    reason: "Customer requested cancellation.",
                };

                const cancelled = await serviceOrderRepository.cancelServiceOrder(input);

                expect(cancelled).toBe(false);

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("DELIVERED");
                expect(serviceOrderFound?.cancelledAt).toBeNull();
                expect(serviceOrderFound?.cancelReason).toBeNull();
            });

            it("should return false when the service order is already cancelled", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                await serviceOrderRepository.cancelServiceOrder({
                    serviceOrderId: serviceOrder!.id,
                    reason: "First cancellation.",
                });

                const cancelled = await serviceOrderRepository.cancelServiceOrder({
                    serviceOrderId: serviceOrder!.id,
                    reason: "Second cancellation attempt.",
                });

                expect(cancelled).toBe(false);

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("CANCELLED");
                expect(serviceOrderFound?.cancelReason).toBe("First cancellation.");
            });

            it("should return false when the service order does not exist", async () => {
                const cancelled = await serviceOrderRepository.cancelServiceOrder({
                    serviceOrderId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    reason: "Customer requested cancellation.",
                });

                expect(cancelled).toBe(false);
            });

            it("should use the transaction client when provided", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const input: CancelServiceOrderData = {
                    serviceOrderId: serviceOrder!.id,
                    reason: "Customer requested cancellation.",
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        const cancelled = await serviceOrderRepository.cancelServiceOrder(input, tx);
                        expect(cancelled).toBe(true);

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("WAITING_DIAGNOSIS");
                expect(serviceOrderFound?.cancelledAt).toBeNull();
                expect(serviceOrderFound?.cancelReason).toBeNull();
            });
        });

        describe("updateServiceOrderStatus", () => {
            it("should update the status when the current status is in expectedStatuses and return true", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const input: UpdateServiceOrderStatusData = {
                    serviceOrderId: serviceOrder!.id,
                    expectedStatuses: ["WAITING_DIAGNOSIS"],
                    toStatus: "IN_DIAGNOSIS",
                };

                const updated = await serviceOrderRepository.updateServiceOrderStatus(input);

                expect(updated).toBe(true);

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("IN_DIAGNOSIS");
                expect(serviceOrderFound?.updatedAt).toBeTruthy();
            });

            it("should return false when the current status is not in expectedStatuses", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "DELIVERED" })
                    .build();

                const input: UpdateServiceOrderStatusData = {
                    serviceOrderId: serviceOrder!.id,
                    expectedStatuses: ["WAITING_DIAGNOSIS", "IN_DIAGNOSIS"],
                    toStatus: "IN_DIAGNOSIS",
                };

                const updated = await serviceOrderRepository.updateServiceOrderStatus(input);

                expect(updated).toBe(false);

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("DELIVERED");
            });

            it("should return false when the service order does not exist", async () => {
                const input: UpdateServiceOrderStatusData = {
                    serviceOrderId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    expectedStatuses: ["WAITING_DIAGNOSIS"],
                    toStatus: "IN_DIAGNOSIS",
                };

                const updated = await serviceOrderRepository.updateServiceOrderStatus(input);

                expect(updated).toBe(false);
            });

            it("should accept multiple expected statuses", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .build();

                const input: UpdateServiceOrderStatusData = {
                    serviceOrderId: serviceOrder!.id,
                    expectedStatuses: ["WAITING_DIAGNOSIS", "IN_DIAGNOSIS", "AWAITING_QUOTE"],
                    toStatus: "AWAITING_APPROVAL",
                };

                const updated = await serviceOrderRepository.updateServiceOrderStatus(input);

                expect(updated).toBe(true);

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("AWAITING_APPROVAL");
            });

            it("should use the transaction client when provided", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const input: UpdateServiceOrderStatusData = {
                    serviceOrderId: serviceOrder!.id,
                    expectedStatuses: ["WAITING_DIAGNOSIS"],
                    toStatus: "IN_DIAGNOSIS",
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        const updated = await serviceOrderRepository.updateServiceOrderStatus(input, tx);
                        expect(updated).toBe(true);

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrder!.id },
                });

                expect(serviceOrderFound?.status).toBe("WAITING_DIAGNOSIS");
                expect(serviceOrderFound?.updatedAt).toBeNull();
            });
        });

        describe("createDiagnosis", () => {
            let userId: string;
            let serviceOrderId: string;

            beforeEach(async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .build();

                userId = user.id;
                serviceOrderId = serviceOrder!.id;
            });

            it("should insert a new diagnosis into the database", async () => {
                const input: StartDiagnosisInput = {
                    serviceOrderId,
                    createdById: userId,
                };

                const diagnosisCreated = await serviceOrderRepository.createDiagnosis(input);

                expect(diagnosisCreated).toBeTruthy();

                const diagnosisFound = await prisma.diagnosis.findUnique({
                    where: { id: diagnosisCreated.id },
                });

                expect(diagnosisFound).not.toBeNull();
                expect(diagnosisFound?.id).toBe(diagnosisCreated.id);
                expect(diagnosisFound?.serviceOrderId).toBe(serviceOrderId);
                expect(diagnosisFound?.createdById).toBe(userId);
                expect(diagnosisFound?.result).toBeNull();
                expect(diagnosisFound?.completedAt).toBeNull();
                expect(diagnosisFound?.createdAt).toBeTruthy();
            });

            it("should throw when a diagnosis already exists for the service order", async () => {
                const input: StartDiagnosisInput = {
                    serviceOrderId,
                    createdById: userId,
                };

                await serviceOrderRepository.createDiagnosis(input);

                await expect(serviceOrderRepository.createDiagnosis(input))
                    .rejects.toThrow();
            });

            it("should use the transaction client when provided", async () => {
                const input: StartDiagnosisInput = {
                    serviceOrderId,
                    createdById: userId,
                };

                let diagnosisCreatedId: string | undefined;

                await expect(
                    prisma.$transaction(async (tx) => {
                        const diagnosisCreated = await serviceOrderRepository.createDiagnosis(input, tx);

                        diagnosisCreatedId = diagnosisCreated.id;

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                if (diagnosisCreatedId === undefined) {
                    throw new Error("diagnosisCreatedId should have been defined");
                }

                const diagnosisFound = await prisma.diagnosis.findUnique({
                    where: { id: diagnosisCreatedId },
                });

                expect(diagnosisFound).toBeNull();
            });
        });

        describe("createFinding", () => {
            it("should insert a new finding into the database", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const input: CreateFindingInput = {
                    diagnosisId: diagnosis!.id,
                    createdById: user.id,
                    description: "Battery capacity below expected level",
                    repairable: true,
                };

                const findingCreated = await serviceOrderRepository.createFinding(input);

                expect(findingCreated).toBeTruthy();
                expect(findingCreated?.id).toBeTruthy();
                expect(findingCreated?.diagnosisId).toBe(diagnosis!.id);
                expect(findingCreated?.createdById).toBe(user.id);
                expect(findingCreated?.description).toBe(input.description);
                expect(findingCreated?.repairable).toBe(true);
                expect(findingCreated?.createdAt).toBeTruthy();
                expect(findingCreated?.updatedAt).toBeNull();
                expect(findingCreated?.updatedById).toBeNull();

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingCreated!.id },
                });

                expect(findingFound).not.toBeNull();
            });

            it("should return null when the diagnosis does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreateFindingInput = {
                    diagnosisId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    createdById: user.id,
                    description: "Battery capacity below expected level",
                    repairable: true,
                };

                const findingCreated = await serviceOrderRepository.createFinding(input);

                expect(findingCreated).toBeNull();
            });

            it("should return null when the diagnosis is already completed", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis({ result: "FAULT_FOUND", completedAt: new Date() })
                    .build();

                const input: CreateFindingInput = {
                    diagnosisId: diagnosis!.id,
                    createdById: user.id,
                    description: "Battery capacity below expected level",
                    repairable: true,
                };

                const findingCreated = await serviceOrderRepository.createFinding(input);

                expect(findingCreated).toBeNull();

                const count = await prisma.finding.count();
                expect(count).toBe(0);
            });

            it("should return null when the service order is not IN_DIAGNOSIS", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .withDiagnosis()
                    .build();

                const input: CreateFindingInput = {
                    diagnosisId: diagnosis!.id,
                    createdById: user.id,
                    description: "Battery capacity below expected level",
                    repairable: true,
                };

                const findingCreated = await serviceOrderRepository.createFinding(input);

                expect(findingCreated).toBeNull();

                const count = await prisma.finding.count();
                expect(count).toBe(0);
            });

            it("should throw when the authenticated user does not exist", async () => {
                const { diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const input: CreateFindingInput = {
                    diagnosisId: diagnosis!.id,
                    createdById: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    description: "Battery capacity below expected level",
                    repairable: true,
                };

                await expect(serviceOrderRepository.createFinding(input))
                    .rejects.toThrow();

                const count = await prisma.finding.count();
                expect(count).toBe(0);
            });
        });

        describe("updateFinding", () => {
            it("should update the finding and set updatedById and updatedAt", async () => {
                const { user, findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const input: UpdateFindingInput = {
                    findingId,
                    description: "Battery capacity critically below expected level",
                    repairable: false,
                    updatedById: user.id,
                };

                const findingUpdated = await serviceOrderRepository.updateFinding(input);

                expect(findingUpdated).toBeTruthy();
                expect(findingUpdated?.id).toBe(findingId);
                expect(findingUpdated?.description).toBe("Battery capacity critically below expected level");
                expect(findingUpdated?.repairable).toBe(false);
                expect(findingUpdated?.createdById).toBe(user.id);
                expect(findingUpdated?.updatedById).toBe(user.id);
                expect(findingUpdated?.updatedAt).toBeTruthy();

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound?.description).toBe("Battery capacity critically below expected level");
                expect(findingFound?.repairable).toBe(false);
                expect(findingFound?.updatedById).toBe(user.id);
                expect(findingFound?.updatedAt).toBeTruthy();
            });

            it("should return null when the finding does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: UpdateFindingInput = {
                    findingId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    description: "Battery capacity critically below expected level",
                    repairable: false,
                    updatedById: user.id,
                };

                const findingUpdated = await serviceOrderRepository.updateFinding(input);

                expect(findingUpdated).toBeNull();
            });

            it("should return null when the diagnosis is already completed", async () => {
                const { user, findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis({ result: "FAULT_FOUND", completedAt: new Date() })
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const input: UpdateFindingInput = {
                    findingId,
                    description: "Battery capacity critically below expected level",
                    repairable: false,
                    updatedById: user.id,
                };

                const findingUpdated = await serviceOrderRepository.updateFinding(input);

                expect(findingUpdated).toBeNull();

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound?.description).toBe("Battery capacity below expected level");
                expect(findingFound?.repairable).toBe(true);
                expect(findingFound?.updatedById).toBeNull();
                expect(findingFound?.updatedAt).toBeNull();
            });

            it("should return null when the service order is not IN_DIAGNOSIS", async () => {
                const { user, findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .withDiagnosis()
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const input: UpdateFindingInput = {
                    findingId,
                    description: "Battery capacity critically below expected level",
                    repairable: false,
                    updatedById: user.id,
                };

                const findingUpdated = await serviceOrderRepository.updateFinding(input);

                expect(findingUpdated).toBeNull();

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound?.description).toBe("Battery capacity below expected level");
                expect(findingFound?.updatedById).toBeNull();
            });

            it("should throw when the updated_by user does not exist", async () => {
                const { findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const input: UpdateFindingInput = {
                    findingId,
                    description: "Battery capacity critically below expected level",
                    repairable: false,
                    updatedById: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                };

                await expect(serviceOrderRepository.updateFinding(input))
                    .rejects.toThrow();

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound?.description).toBe("Battery capacity below expected level");
                expect(findingFound?.updatedById).toBeNull();
            });
        });

        describe("deleteFindingById", () => {
            it("should delete the finding and return true", async () => {
                const { findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const deleted = await serviceOrderRepository.deleteFindingById(findingId);

                expect(deleted).toBe(true);

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound).toBeNull();
            });

            it("should return false when the finding does not exist", async () => {
                const deleted = await serviceOrderRepository.deleteFindingById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(deleted).toBe(false);
            });

            it("should return false when the diagnosis is already completed", async () => {
                const { findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis({ result: "FAULT_FOUND", completedAt: new Date() })
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const deleted = await serviceOrderRepository.deleteFindingById(findingId);

                expect(deleted).toBe(false);

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound).not.toBeNull();
            });

            it("should return false when the service order is not IN_DIAGNOSIS", async () => {
                const { findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .withDiagnosis()
                    .withFinding()
                    .build();

                const findingId = findings[0].id;

                const deleted = await serviceOrderRepository.deleteFindingById(findingId);

                expect(deleted).toBe(false);

                const findingFound = await prisma.finding.findUnique({
                    where: { id: findingId },
                });

                expect(findingFound).not.toBeNull();
            });
        });

        describe("completeDiagnosis", () => {
            it("should complete the diagnosis and return the updated record", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const input: CompleteDiagnosisInput = {
                    diagnosisId: diagnosis!.id,
                    result: "FAULT_FOUND",
                    completedById: user.id,
                };

                const diagnosisCompleted = await serviceOrderRepository.completeDiagnosis(input);

                expect(diagnosisCompleted).toBeTruthy();
                expect(diagnosisCompleted?.id).toBe(diagnosis!.id);
                expect(diagnosisCompleted?.result).toBe("FAULT_FOUND");
                expect(diagnosisCompleted?.completedById).toBe(user.id);
                expect(diagnosisCompleted?.completedAt).toBeTruthy();

                const diagnosisFound = await prisma.diagnosis.findUnique({
                    where: { id: diagnosis!.id },
                });

                expect(diagnosisFound?.result).toBe("FAULT_FOUND");
                expect(diagnosisFound?.completedById).toBe(user.id);
                expect(diagnosisFound?.completedAt).toBeTruthy();
            });

            it("should return null when the diagnosis does not exist", async () => {
                const input: CompleteDiagnosisInput = {
                    diagnosisId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    result: "FAULT_FOUND",
                    completedById: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                };

                const diagnosisCompleted = await serviceOrderRepository.completeDiagnosis(input);

                expect(diagnosisCompleted).toBeNull();
            });

            it("should return null when the diagnosis is already completed", async () => {
                const completedBy = await prisma.user.create({
                    data: {
                        firstName: "Jane",
                        lastName: "Smith",
                        email: "jane.smith@example.com",
                        passwordHash: "passwordHash",
                        role: "TECHNICIAN",
                        active: true,
                    },
                    select: { id: true },
                });

                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis({
                        result: "NO_FAULT_FOUND",
                        completedAt: new Date(),
                        completedById: completedBy.id,
                    })
                    .build();

                const input: CompleteDiagnosisInput = {
                    diagnosisId: diagnosis!.id,
                    result: "FAULT_FOUND",
                    completedById: user.id,
                };

                const diagnosisCompleted = await serviceOrderRepository.completeDiagnosis(input);

                expect(diagnosisCompleted).toBeNull();

                const diagnosisFound = await prisma.diagnosis.findUnique({
                    where: { id: diagnosis!.id },
                });

                expect(diagnosisFound?.result).toBe("NO_FAULT_FOUND");
            });

            it("should throw when the completed_by user does not exist", async () => {
                const { diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const input: CompleteDiagnosisInput = {
                    diagnosisId: diagnosis!.id,
                    result: "FAULT_FOUND",
                    completedById: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                };

                await expect(serviceOrderRepository.completeDiagnosis(input))
                    .rejects.toThrow();

                const diagnosisFound = await prisma.diagnosis.findUnique({
                    where: { id: diagnosis!.id },
                });

                expect(diagnosisFound?.result).toBeNull();
                expect(diagnosisFound?.completedById).toBeNull();
                expect(diagnosisFound?.completedAt).toBeNull();
            });

            it("should use the transaction client when provided", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const input: CompleteDiagnosisInput = {
                    diagnosisId: diagnosis!.id,
                    result: "FAULT_FOUND",
                    completedById: user.id,
                };

                const captured: { diagnosis: DiagnosisRecord | null } = { diagnosis: null };

                await expect(
                    prisma.$transaction(async (tx) => {
                        captured.diagnosis = await serviceOrderRepository.completeDiagnosis(input, tx);

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                expect(captured.diagnosis).toBeTruthy();
                expect(captured.diagnosis?.result).toBe("FAULT_FOUND");
                expect(captured.diagnosis?.completedById).toBe(user.id);
                expect(captured.diagnosis?.completedAt).toBeTruthy();

                const diagnosisAfterRollback = await prisma.diagnosis.findUnique({
                    where: { id: diagnosis!.id },
                });

                expect(diagnosisAfterRollback?.result).toBeNull();
                expect(diagnosisAfterRollback?.completedById).toBeNull();
                expect(diagnosisAfterRollback?.completedAt).toBeNull();
            });
        });

        describe("createQuote", () => {
            it("should insert a new quote into the database", async () => {
                const { user, serviceOrder, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .build();

                const input: CreateQuoteInput = {
                    serviceOrderId: serviceOrder!.id,
                    diagnosisId: diagnosis!.id,
                    createdById: user.id,
                };

                const quoteCreated = await serviceOrderRepository.createQuote(input);

                expect(quoteCreated).toBeTruthy();
                expect(quoteCreated?.id).toBeTruthy();
                expect(quoteCreated?.serviceOrderId).toBe(serviceOrder!.id);
                expect(quoteCreated?.diagnosisId).toBe(diagnosis!.id);
                expect(quoteCreated?.createdById).toBe(user.id);
                expect(quoteCreated?.status).toBe("DRAFT");
                expect(quoteCreated?.submittedAt).toBeNull();
                expect(quoteCreated?.respondedAt).toBeNull();
                expect(quoteCreated?.createdAt).toBeTruthy();
                expect(quoteCreated?.updatedAt).toBeNull();

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteCreated!.id },
                });

                expect(quoteFound).not.toBeNull();
            });

            it("should return null when the diagnosis does not exist", async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .build();

                const input: CreateQuoteInput = {
                    serviceOrderId: serviceOrder!.id,
                    diagnosisId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    createdById: user.id,
                };

                const quoteCreated = await serviceOrderRepository.createQuote(input);

                expect(quoteCreated).toBeNull();

                const count = await prisma.quote.count();
                expect(count).toBe(0);
            });

            it("should return null when the diagnosis belongs to a different service order", async () => {
                const scenarioA = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .build();

                const scenarioB = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT", email: "jasondoe@example.com" }) // different email
                    .withCustomer({ email: "marysmith@example.com" })
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .build();

                const input: CreateQuoteInput = {
                    serviceOrderId: scenarioA.serviceOrder!.id,
                    diagnosisId: scenarioB.diagnosis!.id,
                    createdById: scenarioA.user.id,
                };

                const quoteCreated = await serviceOrderRepository.createQuote(input);

                expect(quoteCreated).toBeNull();

                const count = await prisma.quote.count();
                expect(count).toBe(0);
            });

            it("should return null when the service order is not AWAITING_QUOTE", async () => {
                const { user, serviceOrder, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .build();

                const input: CreateQuoteInput = {
                    serviceOrderId: serviceOrder!.id,
                    diagnosisId: diagnosis!.id,
                    createdById: user.id,
                };

                const quoteCreated = await serviceOrderRepository.createQuote(input);

                expect(quoteCreated).toBeNull();

                const count = await prisma.quote.count();
                expect(count).toBe(0);
            });

            it("should throw when the service order already has a current quote", async () => {
                const { user, serviceOrder, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .build();

                const input: CreateQuoteInput = {
                    serviceOrderId: serviceOrder!.id,
                    diagnosisId: diagnosis!.id,
                    createdById: user.id,
                };

                await serviceOrderRepository.createQuote(input);

                await expect(serviceOrderRepository.createQuote(input))
                    .rejects.toThrow();
            });

            it("should throw when the created_by user does not exist", async () => {
                const { serviceOrder, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .build();

                const input: CreateQuoteInput = {
                    serviceOrderId: serviceOrder!.id,
                    diagnosisId: diagnosis!.id,
                    createdById: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa", // not exist
                };

                await expect(serviceOrderRepository.createQuote(input))
                    .rejects.toThrow();
            });
        });

        describe("lockQuoteIfDraft", () => {
            it("should return true and lock the row when the quote is DRAFT", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                await prisma.$transaction(async (tx) => {
                    const locked = await serviceOrderRepository.lockQuoteIfDraft(quoteId, tx);

                    expect(locked).toBe(true);
                });

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.updatedAt).toBeTruthy();
            });

            it("should return false when the quote is not DRAFT", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                await prisma.$transaction(async (tx) => {
                    const locked = await serviceOrderRepository.lockQuoteIfDraft(quoteId, tx);

                    expect(locked).toBe(false);
                });

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.updatedAt).toBeNull();
            });

            it("should return false when the quote does not exist", async () => {
                await prisma.$transaction(async (tx) => {
                    const locked = await serviceOrderRepository.lockQuoteIfDraft(
                        "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                        tx,
                    );

                    expect(locked).toBe(false);
                });
            });
        });

        describe("createQuoteItemAndComponents", () => {
            it("should insert a quote item with its components into the database", async () => {
                const { user, findings, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .build();

                const quoteId = quotes[0].id;

                const input: CreateQuoteItemAndComponentsInput = {
                    quoteId: quoteId,
                    findingId: findings[0].id,
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                        {
                            type: "LABOR",
                            description: "Battery replacement labor",
                            quantity: 1,
                            unitPrice: 20.0,
                        },
                    ],
                };

                const quoteItemCreated = await serviceOrderRepository.createQuoteItemAndComponents(input);

                expect(quoteItemCreated).toBeTruthy();
                expect(quoteItemCreated.id).toBeTruthy();
                expect(quoteItemCreated.quoteId).toBe(quoteId);
                expect(quoteItemCreated.findingId).toBe(findings[0].id);
                expect(quoteItemCreated.description).toBe("Battery replacement");
                expect(quoteItemCreated.decision).toBe("PENDING");
                expect(quoteItemCreated.createdById).toBe(user.id);
                expect(quoteItemCreated.createdAt).toBeTruthy();
                expect(quoteItemCreated.updatedById).toBeNull();
                expect(quoteItemCreated.updatedAt).toBeNull();
                expect(quoteItemCreated.quoteItemComponents).toHaveLength(2);

                const partComponent = quoteItemCreated.quoteItemComponents.find(
                    (c) => c.type === "PART",
                );
                expect(partComponent).toBeTruthy();
                expect(partComponent?.description).toBe("Battery");
                expect(partComponent?.quantity).toBe(1);
                expect(partComponent?.unitPrice.toString()).toBe("80");

                const laborComponent = quoteItemCreated.quoteItemComponents.find(
                    (c) => c.type === "LABOR",
                );
                expect(laborComponent).toBeTruthy();
                expect(laborComponent?.description).toBe("Battery replacement labor");
                expect(laborComponent?.quantity).toBe(1);
                expect(laborComponent?.unitPrice.toString()).toBe("20");

                const quoteItemFound = await prisma.quoteItem.findUnique({
                    where: { id: quoteItemCreated.id },
                    include: { quoteItemComponents: true },
                });

                expect(quoteItemFound).not.toBeNull();
                expect(quoteItemFound?.quoteItemComponents).toHaveLength(2);
            });

            it("should insert a quote item when called with a transaction client", async () => {
                const { user, findings, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .build();


                const input: CreateQuoteItemAndComponentsInput = {
                    quoteId: quotes[0].id,
                    findingId: findings[0].id,
                    description: "Screen replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Replacement screen",
                            quantity: 1,
                            unitPrice: 120.0,
                        },
                    ],
                };

                const quoteItemCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createQuoteItemAndComponents(input, tx),
                );

                expect(quoteItemCreated.id).toBeTruthy();
                expect(quoteItemCreated.quoteItemComponents).toHaveLength(1);
                expect(quoteItemCreated.quoteItemComponents[0].unitPrice.toString()).toBe("120");

                const quoteItemFound = await prisma.quoteItem.findUnique({
                    where: { id: quoteItemCreated.id },
                });

                expect(quoteItemFound).not.toBeNull();
            });

            it("should rollback the quote item when the transaction throws", async () => {
                const { user, findings, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .build();


                const input: CreateQuoteItemAndComponentsInput = {
                    quoteId: quotes[0].id,
                    findingId: findings[0].id,
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                    ],
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.createQuoteItemAndComponents(input, tx);

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const count = await prisma.quoteItem.count();
                expect(count).toBe(0);

                const componentCount = await prisma.quoteItemComponent.count();
                expect(componentCount).toBe(0);
            });

            it("should throw when the quote does not exist", async () => {
                const { user, findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .build();

                const input: CreateQuoteItemAndComponentsInput = {
                    quoteId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    findingId: findings[0].id,
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                    ],
                };

                await expect(serviceOrderRepository.createQuoteItemAndComponents(input))
                    .rejects.toThrow();

                const count = await prisma.quoteItem.count();
                expect(count).toBe(0);
            });

            it("should throw when the finding does not exist", async () => {
                const { user, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote()
                    .build();


                const input: CreateQuoteItemAndComponentsInput = {
                    quoteId: quotes[0].id,
                    findingId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                    ],
                };

                await expect(serviceOrderRepository.createQuoteItemAndComponents(input))
                    .rejects.toThrow();

                const count = await prisma.quoteItem.count();
                expect(count).toBe(0);
            });
        });

        describe("updateQuoteItemAndComponents", () => {
            const createFixture = async () => {
                return new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .withQuoteItem({
                        findingIndex: 0,
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                            { type: "LABOR", description: "Battery replacement labor", quantity: 1, unitPrice: 20 },
                        ],
                    })
                    .build();
            };

            it("should update all provided fields of the item and its components", async () => {
                const { user, quoteItems } = await createFixture();
                const quoteItem = quoteItems[0];
                const [firstComponent, secondComponent] = quoteItem.components;

                const input: UpdateQuoteItemAndComponentsInput = {
                    quoteItemId: quoteItem.id,
                    description: "Battery replacement (updated)",
                    updatedById: user.id,
                    components: [
                        {
                            componentId: firstComponent.id,
                            type: "PART",
                            description: "Battery (updated)",
                            quantity: 2,
                            unitPrice: 90,
                        },
                        {
                            componentId: secondComponent.id,
                            type: "LABOR",
                            description: "Labor (updated)",
                            quantity: 2,
                            unitPrice: 25,
                        },
                    ],
                };

                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.updateQuoteItemAndComponents(input, tx),
                );

                expect(updated.id).toBe(quoteItem.id);
                expect(updated.description).toBe("Battery replacement (updated)");
                expect(updated.updatedById).toBe(user.id);
                expect(updated.updatedAt).toBeTruthy();
                expect(updated.quoteItemComponents).toHaveLength(2);

                const updatedPart = updated.quoteItemComponents.find((c) => c.id === firstComponent.id);
                expect(updatedPart?.type).toBe("PART");
                expect(updatedPart?.description).toBe("Battery (updated)");
                expect(updatedPart?.quantity).toBe(2);
                expect(updatedPart?.unitPrice.toString()).toBe("90");
                expect(updatedPart?.updatedAt).toBeTruthy();

                const updatedLabor = updated.quoteItemComponents.find((c) => c.id === secondComponent.id);
                expect(updatedLabor?.description).toBe("Labor (updated)");
                expect(updatedLabor?.unitPrice.toString()).toBe("25");

                const found = await prisma.quoteItem.findUnique({
                    where: { id: quoteItem.id },
                    include: { quoteItemComponents: true },
                });
                expect(found?.description).toBe("Battery replacement (updated)");
                expect(found?.quoteItemComponents).toHaveLength(2);
            });

            it("should update only the provided fields (partial update)", async () => {
                const { user, quoteItems } = await createFixture();
                const quoteItem = quoteItems[0];
                const [firstComponent] = quoteItem.components;

                const input: UpdateQuoteItemAndComponentsInput = {
                    quoteItemId: quoteItem.id,
                    description: null,
                    updatedById: user.id,
                    components: [
                        {
                            componentId: firstComponent.id,
                            type: null,
                            description: null,
                            quantity: 3,
                            unitPrice: null,
                        },
                    ],
                };

                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.updateQuoteItemAndComponents(input, tx),
                );

                expect(updated.description).toBe(quoteItem.description);

                const updatedComponent = updated.quoteItemComponents.find((c) => c.id === firstComponent.id);
                expect(updatedComponent?.quantity).toBe(3);
                expect(updatedComponent?.type).toBe(firstComponent.type);
                expect(updatedComponent?.description).toBe(firstComponent.description);
                expect(updatedComponent?.unitPrice.toString()).toBe(firstComponent.unitPrice.toString());
            });

            it("should update the item without touching components when components array is empty", async () => {
                const { user, quoteItems } = await createFixture();
                const quoteItem = quoteItems[0];

                const input: UpdateQuoteItemAndComponentsInput = {
                    quoteItemId: quoteItem.id,
                    description: "Only the item description changed",
                    updatedById: user.id,
                    components: [],
                };

                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.updateQuoteItemAndComponents(input, tx),
                );

                expect(updated.description).toBe("Only the item description changed");
                expect(updated.quoteItemComponents).toHaveLength(2);

                const found = await prisma.quoteItemComponent.findMany({
                    where: { quoteItemId: quoteItem.id },
                });
                for (const comp of found) {
                    expect(comp.updatedAt).toBeNull();
                }
            });

            it("should throw when the quote item does not exist", async () => {
                const { user } = await createFixture();

                const input: UpdateQuoteItemAndComponentsInput = {
                    quoteItemId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    description: null,
                    updatedById: user.id,
                    components: [],
                };

                await expect(
                    prisma.$transaction((tx) =>
                        serviceOrderRepository.updateQuoteItemAndComponents(input, tx),
                    ),
                ).rejects.toThrow();
            });

            it("should throw when a component does not exist", async () => {
                const { user, quoteItems } = await createFixture();
                const quoteItem = quoteItems[0];

                const input: UpdateQuoteItemAndComponentsInput = {
                    quoteItemId: quoteItem.id,
                    description: null,
                    updatedById: user.id,
                    components: [
                        {
                            componentId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                            type: null,
                            description: null,
                            quantity: 3,
                            unitPrice: null,
                        },
                    ],
                };

                await expect(
                    prisma.$transaction((tx) =>
                        serviceOrderRepository.updateQuoteItemAndComponents(input, tx),
                    ),
                ).rejects.toThrow();
            });

            it("should rollback the item update when a component update fails", async () => {
                const { user, quoteItems } = await createFixture();
                const quoteItem = quoteItems[0];
                const [firstComponent] = quoteItem.components;

                const input: UpdateQuoteItemAndComponentsInput = {
                    quoteItemId: quoteItem.id,
                    description: "Battery replacement (updated)",
                    updatedById: user.id,
                    components: [
                        {
                            componentId: firstComponent.id,
                            type: null,
                            description: null,
                            quantity: 3,
                            unitPrice: null,
                        },
                        {
                            componentId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                            type: null,
                            description: null,
                            quantity: 99,
                            unitPrice: null,
                        },
                    ],
                };

                await expect(
                    prisma.$transaction((tx) =>
                        serviceOrderRepository.updateQuoteItemAndComponents(input, tx),
                    ),
                ).rejects.toThrow();

                const foundItem = await prisma.quoteItem.findUnique({
                    where: { id: quoteItem.id },
                });
                expect(foundItem?.description).toBe(quoteItem.description);
                expect(foundItem?.updatedById).toBeNull();

                const foundFirstComponent = await prisma.quoteItemComponent.findUnique({
                    where: { id: firstComponent.id },
                });
                expect(foundFirstComponent?.quantity).toBe(firstComponent.quantity);
            });
        });

        describe("deleteQuoteItemById", () => {
            it("should delete the quote item and its components, returning true", async () => {
                const { quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .withQuoteItem({
                        findingIndex: 0,
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                            { type: "LABOR", description: "Battery replacement labor", quantity: 1, unitPrice: 20 },
                        ],
                    })
                    .build();

                const quoteItemId = quoteItems[0].id;

                const deleted = await prisma.$transaction((tx) =>
                    serviceOrderRepository.deleteQuoteItemById(quoteItemId, tx),
                );

                expect(deleted).toBe(true);

                const foundItem = await prisma.quoteItem.findUnique({
                    where: { id: quoteItemId },
                });
                expect(foundItem).toBeNull();

                // Components are removed via ON DELETE CASCADE.
                const foundComponents = await prisma.quoteItemComponent.findMany({
                    where: { quoteItemId },
                });
                expect(foundComponents).toEqual([]);
            });

            it("should return false when the quote item does not exist", async () => {
                const deleted = await prisma.$transaction((tx) =>
                    serviceOrderRepository.deleteQuoteItemById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa", tx),
                );

                expect(deleted).toBe(false);
            });

            it("should rollback the deletion when the transaction throws", async () => {
                const { quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .withQuoteItem({
                        findingIndex: 0,
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                        ],
                    })
                    .build();

                const quoteItemId = quoteItems[0].id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.deleteQuoteItemById(quoteItemId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const foundItem = await prisma.quoteItem.findUnique({
                    where: { id: quoteItemId },
                });
                expect(foundItem).not.toBeNull();

                const foundComponents = await prisma.quoteItemComponent.findMany({
                    where: { quoteItemId },
                });
                expect(foundComponents).toHaveLength(1);
            });
        });

        describe("updateQuoteStatus", () => {
            it("should update the status when the current status is in expectedStatuses and return true", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id

                const input: UpdateQuoteStatusData = {
                    quoteId,
                    expectedStatuses: ["DRAFT"],
                    toStatus: "SENT",
                };

                const updated = await serviceOrderRepository.updateQuoteStatus(input);

                expect(updated).toBe(true);

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.status).toBe("SENT");
                expect(quoteFound?.updatedAt).toBeTruthy();
            });

            it("should return false when the current status is not in expectedStatuses", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id

                const input: UpdateQuoteStatusData = {
                    quoteId,
                    expectedStatuses: ["DRAFT"],
                    toStatus: "DECIDED",
                };

                const updated = await serviceOrderRepository.updateQuoteStatus(input);

                expect(updated).toBe(false);

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.status).toBe("SENT");
                expect(quoteFound?.updatedAt).toBeNull();
            });

            it("should return false when the quote does not exist", async () => {
                const input: UpdateQuoteStatusData = {
                    quoteId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    expectedStatuses: ["DRAFT"],
                    toStatus: "SENT",
                };

                const updated = await serviceOrderRepository.updateQuoteStatus(input);

                expect(updated).toBe(false);
            });
        });

        describe("requestQuoteSubmission", () => {
            it("should transition the quote to SUBMISSION_PENDING and record the requester", async () => {
                const { user, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const input: RequestQuoteSubmissionInput = {
                    quoteId,
                    submissionRequestedBy: user.id,
                };

                const updated = await serviceOrderRepository.requestQuoteSubmission(input);

                expect(updated).toBe(true);

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.status).toBe("SUBMISSION_PENDING");
                expect(quoteFound?.submissionRequestedById).toBe(user.id);
                expect(quoteFound?.submittedAt).toBeNull(); // set only when the consumer confirms
                expect(quoteFound?.updatedAt).toBeTruthy();
            });

            it("should return false when the quote is not DRAFT", async () => {
                const { user, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                const input: RequestQuoteSubmissionInput = {
                    quoteId,
                    submissionRequestedBy: user.id,
                };

                const updated = await serviceOrderRepository.requestQuoteSubmission(input);

                expect(updated).toBe(false);

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.status).toBe("SENT");
                expect(quoteFound?.submissionRequestedById).toBeNull();
                expect(quoteFound?.updatedAt).toBeNull();
            });

            it("should return false when the quote does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .build();

                const input: RequestQuoteSubmissionInput = {
                    quoteId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    submissionRequestedBy: user.id,
                };

                const updated = await serviceOrderRepository.requestQuoteSubmission(input);

                expect(updated).toBe(false);
            });

            it("should throw when the submissionRequestedBy user does not exist", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const input: RequestQuoteSubmissionInput = {
                    quoteId,
                    submissionRequestedBy: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                };

                await expect(serviceOrderRepository.requestQuoteSubmission(input))
                    .rejects.toThrow();

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteId },
                });

                expect(quoteFound?.status).toBe("DRAFT");
                expect(quoteFound?.submissionRequestedById).toBeNull();
            });
        });

        describe("markQuoteSubmittedById", () => {
            it("should transition SUBMISSION_PENDING to SENT and set submittedAt", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SUBMISSION_PENDING" })
                    .build();

                const quoteId = quotes[0]!.id;

                const before = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(before?.status).toBe("SUBMISSION_PENDING");
                expect(before?.submittedAt).toBeNull();
                expect(before?.updatedAt).toBeNull();

                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteSubmittedById(quoteId, tx),
                );

                expect(updated).toBe(true);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SENT");
                expect(after?.submittedAt).toBeTruthy();
                expect(after?.updatedAt).toBeTruthy();
            });

            it("should return false when the quote is in another status", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteSubmittedById(quoteId, tx),
                );

                expect(updated).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DRAFT");
                expect(after?.submittedAt).toBeNull();
            });

            it("should return false when the quote already has submittedAt but is still SUBMISSION_PENDING (inconsistent state)", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SUBMISSION_PENDING", submittedAt: new Date() })
                    .build();

                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteSubmittedById(quotes[0]!.id, tx),
                );

                expect(updated).toBe(false);
            });

            it("should return false when the quote does not exist", async () => {
                const updated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteSubmittedById(
                        "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                        tx,
                    ),
                );

                expect(updated).toBe(false);
            });

            it("should rollback when the transaction throws", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SUBMISSION_PENDING" })
                    .build();

                const quoteId = quotes[0]!.id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.markQuoteSubmittedById(quoteId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SUBMISSION_PENDING");
                expect(after?.submittedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });
        });

        describe("lockServiceOrderIfInStatuses", () => {
            it("should lock the row, set updated_at and return the actual status when it matches", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                const before = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(before?.status).toBe("IN_DIAGNOSIS");
                expect(before?.updatedAt).toBeNull();

                const locked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.lockServiceOrderIfInStatuses(
                        serviceOrderId,
                        ["IN_DIAGNOSIS"],
                        tx,
                    ),
                );

                expect(locked).toBe("IN_DIAGNOSIS");

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("IN_DIAGNOSIS");
                expect(after?.updatedAt).toBeTruthy();
            });

            it("should return the actual status (read under lock) when multiple statuses are allowed", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .build();

                const locked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.lockServiceOrderIfInStatuses(
                        serviceOrder!.id,
                        ["WAITING_DIAGNOSIS", "IN_DIAGNOSIS", "AWAITING_QUOTE"],
                        tx,
                    ),
                );

                expect(locked).toBe("AWAITING_QUOTE");
            });

            it("should return null and leave the row untouched when the status is not allowed", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "DELIVERED" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                const locked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.lockServiceOrderIfInStatuses(
                        serviceOrderId,
                        ["WAITING_DIAGNOSIS", "IN_DIAGNOSIS"],
                        tx,
                    ),
                );

                expect(locked).toBeNull();

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("DELIVERED");
                expect(after?.updatedAt).toBeNull();
            });

            it("should return null when the service order does not exist", async () => {
                const locked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.lockServiceOrderIfInStatuses(
                        "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                        ["WAITING_DIAGNOSIS"],
                        tx,
                    ),
                );

                expect(locked).toBeNull();
            });

            it("should rollback the lock when the transaction throws", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.lockServiceOrderIfInStatuses(
                            serviceOrderId,
                            ["IN_DIAGNOSIS"],
                            tx,
                        );
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("IN_DIAGNOSIS");
                expect(after?.updatedAt).toBeNull();
            });
        });

        describe("supersedeQuote", () => {
            it("should supersede a SENT quote and return true", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                const before = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(before?.status).toBe("SENT");
                expect(before?.updatedAt).toBeNull();

                const superseded = await prisma.$transaction((tx) =>
                    serviceOrderRepository.supersedeQuote(quoteId, tx),
                );

                expect(superseded).toBe(true);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SUPERSEDED");
                expect(after?.updatedAt).toBeTruthy();
            });

            it("should return false and leave the quote untouched when the status is not supersedable", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const superseded = await prisma.$transaction((tx) =>
                    serviceOrderRepository.supersedeQuote(quoteId, tx),
                );

                expect(superseded).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DRAFT");
                expect(after?.updatedAt).toBeNull();
            });

            it("should return false when the quote does not exist", async () => {
                const superseded = await prisma.$transaction((tx) =>
                    serviceOrderRepository.supersedeQuote(
                        "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                        tx,
                    ),
                );

                expect(superseded).toBe(false);
            });

            it("should rollback the supersede when the transaction throws", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.supersedeQuote(quoteId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SENT");
                expect(after?.updatedAt).toBeNull();
            });
        });

        describe("cloneQuote", () => {
            let reviewerId: string;

            beforeEach(async () => {
                const reviewer = await prisma.user.create({
                    data: {
                        firstName: "Jane",
                        lastName: "Reviewer",
                        email: "jane.reviewer@example.com",
                        passwordHash: "passwordHash",
                        role: "TECHNICIAN",
                        active: true,
                    },
                    select: { id: true },
                });

                reviewerId = reviewer.id;
            });

            it("should clone a SUPERSEDED quote into a new DRAFT, resetting decision and overriding created_by", async () => {
                const { user, diagnosis, serviceOrder, findings, quotes, quoteItems } =
                    await new ServiceOrderBuilder(prisma)
                        .withUser({ role: "ATTENDANT" })
                        .withCustomer()
                        .withDevice()
                        .withServiceOrder({ status: "AWAITING_QUOTE" })
                        .withDiagnosis({ result: "FAULT_FOUND" })
                        .withFinding({ description: "Battery degraded", repairable: true })
                        .withFinding({ description: "Screen cracked", repairable: true })
                        .withQuote({ status: "SUPERSEDED" })
                        .withQuoteItem({
                            quoteIndex: 0,
                            findingIndex: 0,
                            description: "Battery replacement",
                            decision: "APPROVED",
                            components: [
                                { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                                { type: "LABOR", description: "Replacement labor", quantity: 2, unitPrice: 25.5 },
                            ],
                        })
                        .withQuoteItem({
                            quoteIndex: 0,
                            findingIndex: 1,
                            description: "Screen replacement",
                            components: [
                                { type: "PART", description: "Screen", quantity: 3, unitPrice: 120 },
                            ],
                        })
                        .build();

                const sourceQuoteId = quotes[0]!.id;

                const cloned = await prisma.$transaction((tx) =>
                    serviceOrderRepository.cloneQuote(sourceQuoteId, reviewerId, tx),
                );

                // --- New quote row ---
                expect(cloned.id).not.toBe(sourceQuoteId);
                expect(cloned.serviceOrderId).toBe(serviceOrder!.id);
                expect(cloned.diagnosisId).toBe(diagnosis!.id);
                expect(cloned.status).toBe("DRAFT");
                expect(cloned.createdById).toBe(reviewerId);
                expect(cloned.createdById).not.toBe(user.id);
                expect(cloned.submittedAt).toBeNull();
                expect(cloned.respondedAt).toBeNull();
                expect(cloned.createdAt).toBeTruthy();
                expect(cloned.updatedAt).toBeNull();

                // --- Cloned items + components: fresh ids, decision reset, FKs preserved,
                // components correlated to the right parent and all fields copied ---
                const clonedItems = await prisma.quoteItem.findMany({
                    where: { quoteId: cloned.id },
                    include: { quoteItemComponents: true },
                });
                expect(clonedItems).toHaveLength(2);

                const clonedBattery = clonedItems.find((i) => i.description === "Battery replacement")!;
                expect(clonedBattery.id).not.toBe(quoteItems[0].id);
                expect(clonedBattery.findingId).toBe(findings[0].id);
                expect(clonedBattery.decision).toBe("PENDING");
                expect(clonedBattery.createdById).toBe(reviewerId);
                expect(clonedBattery.quoteItemComponents).toHaveLength(2);

                const batteryPart = clonedBattery.quoteItemComponents.find((c) => c.type === "PART")!;
                expect(batteryPart.description).toBe("Battery");
                expect(batteryPart.quantity).toBe(1);
                expect(batteryPart.unitPrice.toString()).toBe("80");

                const batteryLabor = clonedBattery.quoteItemComponents.find((c) => c.type === "LABOR")!;
                expect(batteryLabor.description).toBe("Replacement labor");
                expect(batteryLabor.quantity).toBe(2);
                expect(batteryLabor.unitPrice.toString()).toBe("25.5");

                const clonedScreen = clonedItems.find((i) => i.description === "Screen replacement")!;
                expect(clonedScreen.id).not.toBe(quoteItems[1].id);
                expect(clonedScreen.findingId).toBe(findings[1].id);
                expect(clonedScreen.decision).toBe("PENDING");
                expect(clonedScreen.quoteItemComponents).toHaveLength(1);

                const screenPart = clonedScreen.quoteItemComponents[0];
                expect(screenPart.type).toBe("PART");
                expect(screenPart.description).toBe("Screen");
                expect(screenPart.quantity).toBe(3);
                expect(screenPart.unitPrice.toString()).toBe("120");

                // --- Source row untouched ---
                const sourceAfter = await prisma.quote.findUnique({ where: { id: sourceQuoteId } });
                expect(sourceAfter?.status).toBe("SUPERSEDED");
                expect(sourceAfter?.createdById).toBe(user.id);
            });

            it("should clone a quote with no items into an empty DRAFT quote", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SUPERSEDED" })
                    .build();

                const cloned = await prisma.$transaction((tx) =>
                    serviceOrderRepository.cloneQuote(quotes[0]!.id, reviewerId, tx),
                );

                expect(cloned.status).toBe("DRAFT");

                const clonedItems = await prisma.quoteItem.findMany({
                    where: { quoteId: cloned.id },
                });
                expect(clonedItems).toEqual([]);
            });

            it("should throw notFound when the source quote does not exist", async () => {
                await expect(
                    prisma.$transaction((tx) =>
                        serviceOrderRepository.cloneQuote(
                            "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                            reviewerId,
                            tx,
                        ),
                    ),
                ).rejects.toThrow("Quote not found");
            });

            it("should rollback the clone when the transaction throws", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SUPERSEDED" })
                    .withQuoteItem({
                        quoteIndex: 0,
                        description: "Item",
                        components: [
                            { type: "PART", description: "Part", quantity: 1, unitPrice: 10 },
                        ],
                    })
                    .build();

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.cloneQuote(quotes[0]!.id, reviewerId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                // Only the source quote + item + component survive (all cloned rows rolled back).
                expect(await prisma.quote.count()).toBe(1);
            });
        });

        describe("markQuoteDecided", () => {
            it("should transition SENT to DECIDED, set respondedAt and updatedAt, and return true", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                const before = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(before?.status).toBe("SENT");
                expect(before?.respondedAt).toBeNull();
                expect(before?.updatedAt).toBeNull();

                const marked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteDecided(quoteId, tx),
                );

                expect(marked).toBe(true);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DECIDED");
                expect(after?.respondedAt).toBeTruthy();
                expect(after?.updatedAt).toBeTruthy();
            });

            it("should return false and leave the quote untouched when the status is not SENT", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const marked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteDecided(quoteId, tx),
                );

                expect(marked).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DRAFT");
                expect(after?.respondedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });

            it("should return false when the quote is SENT but already has respondedAt (inconsistent state)", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({
                        status: "SENT",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .build();

                const quoteId = quotes[0]!.id;

                const marked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteDecided(quoteId, tx),
                );

                expect(marked).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SENT");
            });

            it("should return false when the quote does not exist", async () => {
                const marked = await prisma.$transaction((tx) =>
                    serviceOrderRepository.markQuoteDecided(
                        "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                        tx,
                    ),
                );

                expect(marked).toBe(false);
            });

            it("should rollback when the transaction throws", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.markQuoteDecided(quoteId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SENT");
                expect(after?.respondedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });
        });

        describe("applyQuoteItemDecisions", () => {
            const setupQuoteWithItems = async () => {
                return new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .withQuoteItem({
                        quoteIndex: 0,
                        findingIndex: 0,
                        description: "Item A",
                        components: [{ type: "PART", description: "Part A", quantity: 1, unitPrice: 10 }],
                    })
                    .withQuoteItem({
                        quoteIndex: 0,
                        findingIndex: 0,
                        description: "Item B",
                        components: [{ type: "PART", description: "Part B", quantity: 1, unitPrice: 20 }],
                    })
                    .build();
            };

            it("should apply all decisions and return true", async () => {
                const { quotes, quoteItems } = await setupQuoteWithItems();
                const quoteId = quotes[0]!.id;

                const input: ApplyQuoteItemDecisionsData = {
                    quoteId,
                    itemDecisions: [
                        { quoteItemId: quoteItems[0].id, decision: "APPROVED" },
                        { quoteItemId: quoteItems[1].id, decision: "APPROVED" },
                    ],
                };

                const applied = await prisma.$transaction((tx) =>
                    serviceOrderRepository.applyQuoteItemDecisions(input, tx),
                );

                expect(applied).toBe(true);

                const items = await prisma.quoteItem.findMany({
                    where: { quoteId },
                    orderBy: { createdAt: "asc" },
                });
                expect(items[0].decision).toBe("APPROVED");
                expect(items[1].decision).toBe("APPROVED");
                expect(items[0].updatedAt).toBeTruthy();
                expect(items[1].updatedAt).toBeTruthy();
            });

            it("should return true when the decisions array is empty", async () => {
                const { quotes } = await setupQuoteWithItems();

                const input: ApplyQuoteItemDecisionsData = {
                    quoteId: quotes[0]!.id,
                    itemDecisions: [],
                };

                const applied = await prisma.$transaction((tx) =>
                    serviceOrderRepository.applyQuoteItemDecisions(input, tx),
                );

                expect(applied).toBe(true);
            });

            it("should return false and not update an item from a different quote", async () => {
                const scenarioA = await setupQuoteWithItems();

                const scenarioB = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT", email: "other.user@example.com" })
                    .withCustomer({ email: "other.customer@example.com" })
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .withQuoteItem({
                        quoteIndex: 0,
                        findingIndex: 0,
                        description: "Other quote item",
                        components: [{ type: "PART", description: "Part", quantity: 1, unitPrice: 10 }],
                    })
                    .build();

                const foreignItemId = scenarioB.quoteItems[0].id;

                const input: ApplyQuoteItemDecisionsData = {
                    quoteId: scenarioA.quotes[0]!.id,
                    itemDecisions: [{ quoteItemId: foreignItemId, decision: "APPROVED" }],
                };

                const applied = await prisma.$transaction((tx) =>
                    serviceOrderRepository.applyQuoteItemDecisions(input, tx),
                );

                expect(applied).toBe(false);

                const foreignItem = await prisma.quoteItem.findUnique({ where: { id: foreignItemId } });
                expect(foreignItem?.decision).toBe("PENDING");
                expect(foreignItem?.updatedAt).toBeNull();
            });

            it("should return false when a quoteItemId does not exist", async () => {
                const { quotes, quoteItems } = await setupQuoteWithItems();
                const quoteId = quotes[0]!.id;

                const input: ApplyQuoteItemDecisionsData = {
                    quoteId,
                    itemDecisions: [
                        { quoteItemId: quoteItems[0].id, decision: "APPROVED" },
                        { quoteItemId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa", decision: "APPROVED" },
                    ],
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        const applied = await serviceOrderRepository.applyQuoteItemDecisions(input, tx);
                        if (!applied) throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const items = await prisma.quoteItem.findMany({
                    where: { quoteId },
                    orderBy: { createdAt: "asc" },
                });
                expect(items[0].decision).toBe("PENDING");
                expect(items[1].decision).toBe("PENDING");
            });

            it("should rollback the partial batch when the transaction throws", async () => {
                const { quotes, quoteItems } = await setupQuoteWithItems();
                const quoteId = quotes[0]!.id;

                const input: ApplyQuoteItemDecisionsData = {
                    quoteId,
                    itemDecisions: [
                        { quoteItemId: quoteItems[0].id, decision: "APPROVED" },
                        { quoteItemId: quoteItems[1].id, decision: "APPROVED" },
                    ],
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.applyQuoteItemDecisions(input, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const items = await prisma.quoteItem.findMany({
                    where: { quoteId },
                    orderBy: { createdAt: "asc" },
                });
                expect(items[0].decision).toBe("PENDING");
                expect(items[1].decision).toBe("PENDING");
            });
        });

        describe("createPreApproved", () => {
            it("should insert a service order in AWAITING_QUOTE status deriving customerId from the device", async () => {
                const { user, customer, device } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreatePreApprovedServiceOrderData = {
                    deviceId: device.id,
                    reportedProblem: "Screen is cracked and touch is not responding.",
                    createdById: user.id,
                };

                const serviceOrderCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createPreApproved(input, tx),
                );

                expect(serviceOrderCreated).toBeTruthy();

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrderCreated!.id },
                });

                expect(serviceOrderFound).not.toBeNull();
                expect(serviceOrderFound?.id).toBe(serviceOrderCreated!.id);
                expect(serviceOrderFound?.deviceId).toBe(device.id);
                expect(serviceOrderFound?.customerId).toBe(customer.id);
                expect(serviceOrderFound?.reportedProblem).toBe(input.reportedProblem);
                expect(serviceOrderFound?.status).toBe("AWAITING_QUOTE");
                expect(serviceOrderFound?.createdById).toBe(user.id);
                expect(serviceOrderFound?.cancelledAt).toBeNull();
                expect(serviceOrderFound?.cancelReason).toBeNull();
                expect(serviceOrderFound?.finishedAt).toBeNull();
                expect(serviceOrderFound?.createdAt).toBeTruthy();
                expect(serviceOrderFound?.updatedAt).toBeNull();
            });

            it("should return null when the device does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreatePreApprovedServiceOrderData = {
                    deviceId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    reportedProblem: "Screen is cracked.",
                    createdById: user.id,
                };

                const serviceOrderCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createPreApproved(input, tx),
                );

                expect(serviceOrderCreated).toBeNull();

                const count = await prisma.serviceOrder.count();
                expect(count).toBe(0);
            });

            it("should rollback when the transaction throws", async () => {
                const { user, device } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreatePreApprovedServiceOrderData = {
                    deviceId: device.id,
                    reportedProblem: "Screen is cracked.",
                    createdById: user.id,
                };

                let serviceOrderCreatedId: string | undefined;

                await expect(
                    prisma.$transaction(async (tx) => {
                        const serviceOrderCreated = await serviceOrderRepository.createPreApproved(input, tx);

                        serviceOrderCreatedId = serviceOrderCreated!.id;

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                if (serviceOrderCreatedId === undefined) {
                    throw new Error("serviceOrderCreatedId should have been defined");
                }

                const serviceOrderFound = await prisma.serviceOrder.findUnique({
                    where: { id: serviceOrderCreatedId },
                });

                expect(serviceOrderFound).toBeNull();
            });
        });

        describe("createPreApprovedQuote", () => {
            it("should insert a DRAFT quote with null diagnosisId when the service order is AWAITING_QUOTE", async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .build();

                const input: CreatePreApprovedQuoteData = {
                    serviceOrderId: serviceOrder!.id,
                    createdById: user.id,
                };

                const quoteCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createPreApprovedQuote(input, tx),
                );

                expect(quoteCreated).toBeTruthy();
                expect(quoteCreated?.id).toBeTruthy();
                expect(quoteCreated?.serviceOrderId).toBe(serviceOrder!.id);
                expect(quoteCreated?.diagnosisId).toBeNull();
                expect(quoteCreated?.status).toBe("DRAFT");
                expect(quoteCreated?.submittedAt).toBeNull();
                expect(quoteCreated?.respondedAt).toBeNull();
                expect(quoteCreated?.createdById).toBe(user.id);
                expect(quoteCreated?.createdAt).toBeTruthy();
                expect(quoteCreated?.updatedAt).toBeNull();

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteCreated!.id },
                });

                expect(quoteFound).not.toBeNull();
                expect(quoteFound?.diagnosisId).toBeNull();
                expect(quoteFound?.status).toBe("DRAFT");
            });

            it("should return null when the service order is not AWAITING_QUOTE", async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "WAITING_DIAGNOSIS" })
                    .build();

                const input: CreatePreApprovedQuoteData = {
                    serviceOrderId: serviceOrder!.id,
                    createdById: user.id,
                };

                const quoteCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createPreApprovedQuote(input, tx),
                );

                expect(quoteCreated).toBeNull();

                const count = await prisma.quote.count();
                expect(count).toBe(0);
            });

            it("should return null when the service order does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreatePreApprovedQuoteData = {
                    serviceOrderId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    createdById: user.id,
                };

                const quoteCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createPreApprovedQuote(input, tx),
                );

                expect(quoteCreated).toBeNull();

                const count = await prisma.quote.count();
                expect(count).toBe(0);
            });

            it("should rollback when the transaction throws", async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .build();

                const input: CreatePreApprovedQuoteData = {
                    serviceOrderId: serviceOrder!.id,
                    createdById: user.id,
                };

                let quoteCreatedId: string | undefined;

                await expect(
                    prisma.$transaction(async (tx) => {
                        const quoteCreated = await serviceOrderRepository.createPreApprovedQuote(input, tx);

                        quoteCreatedId = quoteCreated!.id;

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                if (quoteCreatedId === undefined) {
                    throw new Error("quoteCreatedId should have been defined");
                }

                const quoteFound = await prisma.quote.findUnique({
                    where: { id: quoteCreatedId },
                });

                expect(quoteFound).toBeNull();
            });
        });

        describe("createPreApprovedQuoteItemAndComponents", () => {
            it("should insert a quote item with decision APPROVED, null findingId and its components", async () => {
                const { user, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const input: CreatePreApprovedQuoteItemAndComponentsInput = {
                    quoteId,
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                        {
                            type: "LABOR",
                            description: "Battery replacement labor",
                            quantity: 1,
                            unitPrice: 20.0,
                        },
                    ],
                };

                const quoteItemCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createPreApprovedQuoteItemAndComponents(input, tx),
                );

                expect(quoteItemCreated).toBeTruthy();
                expect(quoteItemCreated.id).toBeTruthy();
                expect(quoteItemCreated.quoteId).toBe(quoteId);
                expect(quoteItemCreated.findingId).toBeNull();
                expect(quoteItemCreated.description).toBe("Battery replacement");
                expect(quoteItemCreated.decision).toBe("APPROVED");
                expect(quoteItemCreated.createdById).toBe(user.id);
                expect(quoteItemCreated.createdAt).toBeTruthy();
                expect(quoteItemCreated.updatedById).toBeNull();
                expect(quoteItemCreated.updatedAt).toBeNull();
                expect(quoteItemCreated.quoteItemComponents).toHaveLength(2);

                const partComponent = quoteItemCreated.quoteItemComponents.find(
                    (c) => c.type === "PART",
                );
                expect(partComponent?.description).toBe("Battery");
                expect(partComponent?.quantity).toBe(1);
                expect(partComponent?.unitPrice.toString()).toBe("80");

                const laborComponent = quoteItemCreated.quoteItemComponents.find(
                    (c) => c.type === "LABOR",
                );
                expect(laborComponent?.description).toBe("Battery replacement labor");
                expect(laborComponent?.quantity).toBe(1);
                expect(laborComponent?.unitPrice.toString()).toBe("20");

                const quoteItemFound = await prisma.quoteItem.findUnique({
                    where: { id: quoteItemCreated.id },
                    include: { quoteItemComponents: true },
                });

                expect(quoteItemFound).not.toBeNull();
                expect(quoteItemFound?.decision).toBe("APPROVED");
                expect(quoteItemFound?.findingId).toBeNull();
                expect(quoteItemFound?.quoteItemComponents).toHaveLength(2);
            });

            it("should throw when the quote does not exist", async () => {
                const { user } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const input: CreatePreApprovedQuoteItemAndComponentsInput = {
                    quoteId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                    ],
                };

                await expect(
                    prisma.$transaction((tx) =>
                        serviceOrderRepository.createPreApprovedQuoteItemAndComponents(input, tx),
                    ),
                ).rejects.toThrow();

                const count = await prisma.quoteItem.count();
                expect(count).toBe(0);
            });

            it("should rollback when the transaction throws", async () => {
                const { user, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withQuote({ status: "DRAFT" })
                    .build();

                const input: CreatePreApprovedQuoteItemAndComponentsInput = {
                    quoteId: quotes[0]!.id,
                    description: "Battery replacement",
                    createdById: user.id,
                    components: [
                        {
                            type: "PART",
                            description: "Battery",
                            quantity: 1,
                            unitPrice: 80.0,
                        },
                    ],
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.createPreApprovedQuoteItemAndComponents(input, tx);

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const count = await prisma.quoteItem.count();
                expect(count).toBe(0);

                const componentCount = await prisma.quoteItemComponent.count();
                expect(componentCount).toBe(0);
            });
        });

        describe("finalizePreApprovedQuote", () => {
            const buildPreApprovedQuote = async () => {
                const scenario = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withQuote({ status: "DRAFT" })
                    .withQuoteItem({
                        quoteIndex: 0,
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                        ],
                    })
                    .build();

                return scenario;
            };

            it("should transition a pre-approved DRAFT quote to DECIDED with respondedAt and updatedAt set", async () => {
                const { quotes } = await buildPreApprovedQuote();
                const quoteId = quotes[0]!.id;

                const before = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(before?.status).toBe("DRAFT");
                expect(before?.diagnosisId).toBeNull();
                expect(before?.respondedAt).toBeNull();
                expect(before?.submittedAt).toBeNull();
                expect(before?.updatedAt).toBeNull();

                const finalized = await prisma.$transaction((tx) =>
                    serviceOrderRepository.finalizePreApprovedQuote(quoteId, tx),
                );

                expect(finalized).toBe(true);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DECIDED");
                expect(after?.respondedAt).toBeTruthy();
                expect(after?.updatedAt).toBeTruthy();
                expect(after?.submittedAt).toBeNull(); // never submitted — no client approval step
            });

            it("should return false and leave the quote untouched when the status is not DRAFT", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_APPROVAL" })
                    .withDiagnosis()
                    .withQuote({ status: "SENT", submittedAt: new Date() })
                    .build();

                const quoteId = quotes[0]!.id;

                const finalized = await prisma.$transaction((tx) =>
                    serviceOrderRepository.finalizePreApprovedQuote(quoteId, tx),
                );

                expect(finalized).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("SENT");
                expect(after?.respondedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });

            it("should return false when the quote has a diagnosis (standard flow)", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ description: "Battery degraded", repairable: true })
                    .withQuote({ status: "DRAFT" })
                    .withQuoteItem({
                        quoteIndex: 0,
                        findingIndex: 0,
                        description: "Standard item",
                        components: [
                            { type: "PART", description: "Part", quantity: 1, unitPrice: 10 },
                        ],
                    })
                    .build();

                const quoteId = quotes[0]!.id;

                const finalized = await prisma.$transaction((tx) =>
                    serviceOrderRepository.finalizePreApprovedQuote(quoteId, tx),
                );

                expect(finalized).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DRAFT");
                expect(after?.diagnosisId).toBeTruthy();
                expect(after?.respondedAt).toBeNull();
            });

            it("should return false when the quote has no items (atomic EXISTS guard)", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withQuote({ status: "DRAFT" })
                    .build();

                const quoteId = quotes[0]!.id;

                const finalized = await prisma.$transaction((tx) =>
                    serviceOrderRepository.finalizePreApprovedQuote(quoteId, tx),
                );

                expect(finalized).toBe(false);

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DRAFT");
                expect(after?.respondedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });

            it("should return false when the quote does not exist", async () => {
                const finalized = await prisma.$transaction((tx) =>
                    serviceOrderRepository.finalizePreApprovedQuote(
                        "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                        tx,
                    ),
                );

                expect(finalized).toBe(false);
            });

            it("should rollback when the transaction throws", async () => {
                const { quotes } = await buildPreApprovedQuote();
                const quoteId = quotes[0]!.id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.finalizePreApprovedQuote(quoteId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const after = await prisma.quote.findUnique({ where: { id: quoteId } });
                expect(after?.status).toBe("DRAFT");
                expect(after?.respondedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });
        });

        describe("createServiceExecutionWithItems", () => {
            it("should create a service execution with the given executed items", async () => {
                const { user, serviceOrder, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement" })
                    .withQuoteItem({ description: "Screen replacement" })
                    .build();

                const input: CreateServiceExecutionWithItemsInput = {
                    serviceOrderId: serviceOrder!.id,
                    performedById: user.id,
                    quoteItemIds: [quoteItems[0]!.id, quoteItems[1]!.id],
                };

                const executionCreated = await prisma.$transaction((tx) =>
                    serviceOrderRepository.createServiceExecutionWithItems(input, tx),
                );

                expect(executionCreated).toBeTruthy();
                expect(executionCreated.serviceOrderId).toBe(serviceOrder!.id);
                expect(executionCreated.performedById).toBe(user.id);
                expect(executionCreated.executedItems).toHaveLength(2);
                expect(executionCreated.executedItems.map((i) => i.quoteItemId).sort())
                    .toEqual([quoteItems[0]!.id, quoteItems[1]!.id].sort());

                const found = await prisma.serviceExecution.findUnique({
                    where: { id: executionCreated.id },
                    include: { executedItems: true },
                });
                expect(found).not.toBeNull();
                expect(found?.executedItems).toHaveLength(2);
            });

            it("should throw when a quote item is already executed (unique constraint)", async () => {
                const { user, serviceOrder, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement" })
                    .withExecutedItem({}) // already executed — unique on quote_item_id holds
                    .build();

                const input: CreateServiceExecutionWithItemsInput = {
                    serviceOrderId: serviceOrder!.id,
                    performedById: user.id,
                    quoteItemIds: [quoteItems[0]!.id],
                };

                await expect(
                    prisma.$transaction((tx) =>
                        serviceOrderRepository.createServiceExecutionWithItems(input, tx),
                    ),
                ).rejects.toThrow();

                // Only the one execution/item from the builder exists — the failed
                // attempt must not have persisted anything.
                expect(await prisma.serviceExecution.count()).toBe(1);
                expect(await prisma.executedItem.count()).toBe(1);
            });

            it("should rollback when the transaction throws", async () => {
                const { user, serviceOrder, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement" })
                    .build();

                const input: CreateServiceExecutionWithItemsInput = {
                    serviceOrderId: serviceOrder!.id,
                    performedById: user.id,
                    quoteItemIds: [quoteItems[0]!.id],
                };

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.createServiceExecutionWithItems(input, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                expect(await prisma.serviceExecution.count()).toBe(0);
                expect(await prisma.executedItem.count()).toBe(0);
            });
        });

        describe("completeExecutedItems", () => {
            it("should only complete items whose completedAt is null and return the matching count", async () => {
                const alreadyCompletedAt = new Date("2026-01-01T00:00:00Z");

                const { executedItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .withExecutedItem({ quoteItemIndex: 0, completedAt: alreadyCompletedAt })
                    .withExecutedItem({ quoteItemIndex: 1 })
                    .build();

                const ids = executedItems.map((i) => i.id);

                const count = await prisma.$transaction((tx) =>
                    serviceOrderRepository.completeExecutedItems(ids, tx),
                );

                // Only the pending item was touched — count reflects rows actually updated.
                expect(count).toBe(1);

                const alreadyCompleted = await prisma.executedItem.findUnique({
                    where: { id: executedItems[0]!.id },
                });
                expect(alreadyCompleted?.completedAt).toEqual(alreadyCompletedAt);

                const newlyCompleted = await prisma.executedItem.findUnique({
                    where: { id: executedItems[1]!.id },
                });
                expect(newlyCompleted?.completedAt).toBeTruthy();
                expect(newlyCompleted?.completedAt).not.toEqual(alreadyCompletedAt);
            });

            it("should return 0 when none of the ids exist", async () => {
                const count = await prisma.$transaction((tx) =>
                    serviceOrderRepository.completeExecutedItems(
                        ["00000000-0000-0000-0000-000000000000"],
                        tx,
                    ),
                );

                expect(count).toBe(0);
            });
        });

        describe("completeServiceExecutionIfAllItemsDone", () => {
            it("should complete the service execution when all executed items are already completed", async () => {
                const { serviceExecution } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .withExecutedItem({ quoteItemIndex: 0, completedAt: new Date() })
                    .withExecutedItem({ quoteItemIndex: 1, completedAt: new Date() })
                    .build();

                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.completeServiceExecutionIfAllItemsDone(serviceExecution!.id, tx),
                );

                expect(result).toBe(true);

                const after = await prisma.serviceExecution.findUnique({
                    where: { id: serviceExecution!.id },
                });
                expect(after?.completedAt).toBeTruthy();
            });

            it("should return false and leave the execution untouched when at least one executed item is still pending", async () => {
                const { serviceExecution } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .withExecutedItem({ quoteItemIndex: 0, completedAt: new Date() })
                    .withExecutedItem({ quoteItemIndex: 1 }) // still pending
                    .build();

                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.completeServiceExecutionIfAllItemsDone(serviceExecution!.id, tx),
                );

                expect(result).toBe(false);

                const after = await prisma.serviceExecution.findUnique({
                    where: { id: serviceExecution!.id },
                });
                expect(after?.completedAt).toBeNull();
            });

            it("should return false when the service execution does not exist", async () => {
                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.completeServiceExecutionIfAllItemsDone(
                        "00000000-0000-0000-0000-000000000000",
                        tx,
                    ),
                );

                expect(result).toBe(false);
            });
        });

        describe("areAllApprovedQuoteItemsExecutedByServiceOrderId", () => {
            it("should return true when every approved item is executed and completed", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .withExecutedItem({ quoteItemIndex: 0, completedAt: new Date() })
                    .withExecutedItem({ quoteItemIndex: 1, completedAt: new Date() })
                    .build();

                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId(
                        serviceOrder!.id,
                        tx,
                    ),
                );

                expect(result).toBe(true);
            });

            it("should return false when there are no approved quote items", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Item A", decision: "PENDING" })
                    .withQuoteItem({ description: "Item B", decision: "DECLINED" })
                    .build();

                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId(
                        serviceOrder!.id,
                        tx,
                    ),
                );

                expect(result).toBe(false);
            });

            it("should return false when an approved item has not been executed", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .withExecutedItem({ quoteItemIndex: 0, completedAt: new Date() })
                    // item 1 has no executed_item row
                    .build();

                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId(
                        serviceOrder!.id,
                        tx,
                    ),
                );

                expect(result).toBe(false);
            });

            it("should return false when an approved item is executed but not completed", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .withExecutedItem({ quoteItemIndex: 0, completedAt: new Date() })
                    .withExecutedItem({ quoteItemIndex: 1 }) // executed but completedAt is null
                    .build();

                const result = await prisma.$transaction((tx) =>
                    serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId(
                        serviceOrder!.id,
                        tx,
                    ),
                );

                expect(result).toBe(false);
            });
        });

        describe("deliverServiceOrderById", () => {
            it("should transition AWAITING_DELIVERY to DELIVERED, set finishedAt and updatedAt, and return true", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                const before = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(before?.status).toBe("AWAITING_DELIVERY");
                expect(before?.finishedAt).toBeNull();
                expect(before?.updatedAt).toBeNull();

                const delivered = await prisma.$transaction((tx) =>
                    serviceOrderRepository.deliverServiceOrderById(serviceOrderId, tx),
                );

                expect(delivered).toBe(true);

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("DELIVERED");
                expect(after?.finishedAt).toBeTruthy();
                expect(after?.updatedAt).toBeTruthy();
            });

            it("should return false and leave the service order untouched when the status is not AWAITING_DELIVERY", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                const delivered = await prisma.$transaction((tx) =>
                    serviceOrderRepository.deliverServiceOrderById(serviceOrderId, tx),
                );

                expect(delivered).toBe(false);

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("IN_MAINTENANCE");
                expect(after?.finishedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });

            it("should return false when the service order is AWAITING_DELIVERY but finishedAt is already set (inconsistent state)", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                // Force the inconsistent state: AWAITING_DELIVERY + finishedAt set.
                // The builder does not expose finishedAt, so we update it directly.
                await prisma.serviceOrder.update({
                    where: { id: serviceOrderId },
                    data: { finishedAt: new Date() },
                });

                const delivered = await prisma.$transaction((tx) =>
                    serviceOrderRepository.deliverServiceOrderById(serviceOrderId, tx),
                );

                expect(delivered).toBe(false);

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("AWAITING_DELIVERY");
            });

            it("should return false when the service order does not exist", async () => {
                const delivered = await prisma.$transaction((tx) =>
                    serviceOrderRepository.deliverServiceOrderById(
                        "00000000-0000-0000-0000-000000000000",
                        tx,
                    ),
                );

                expect(delivered).toBe(false);
            });

            it("should rollback when the transaction throws", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .build();

                const serviceOrderId = serviceOrder!.id;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await serviceOrderRepository.deliverServiceOrderById(serviceOrderId, tx);
                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                const after = await prisma.serviceOrder.findUnique({ where: { id: serviceOrderId } });
                expect(after?.status).toBe("AWAITING_DELIVERY");
                expect(after?.finishedAt).toBeNull();
                expect(after?.updatedAt).toBeNull();
            });
        });
    });

    describe("Reader repository", () => {
        describe("findById", () => {
            it("should return the service order if a service order with the given ID exists", async () => {
                const { user, customer, device, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const serviceOrderFound = await serviceOrderRepository.findById(serviceOrder!.id);

                expect(serviceOrderFound).toBeTruthy();
                expect(serviceOrderFound?.id).toBe(serviceOrder!.id);
                expect(serviceOrderFound?.customerId).toBe(customer.id);
                expect(serviceOrderFound?.deviceId).toBe(device.id);
                expect(serviceOrderFound?.reportedProblem).toBe("Screen is cracked and touch is not responding.");
                expect(serviceOrderFound?.status).toBe("WAITING_DIAGNOSIS");
                expect(serviceOrderFound?.createdById).toBe(user.id);
                expect(serviceOrderFound?.cancelledAt).toBeNull();
                expect(serviceOrderFound?.cancelReason).toBeNull();
                expect(serviceOrderFound?.finishedAt).toBeNull();
                expect(serviceOrderFound?.createdAt).toBeTruthy();
                expect(serviceOrderFound?.updatedAt).toBeNull();
            });

            it("should return null if a service order with the given ID does not exist", async () => {
                const serviceOrder = await serviceOrderRepository.findById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");
                expect(serviceOrder).toBeNull();
            });
        });

        describe("list", () => {
            it("should return service orders ordered by creation date descending and respect the given limit", async () => {
                // Builder for the base chain; direct createMany for the SOs because
                // createdAt (ordering) and finishedAt (partial unique on device) are not
                // exposed by the builder and both are the point of this test.
                const { user, customer, device } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .build();

                const now = new Date();

                const serviceOrders = await prisma.serviceOrder.createManyAndReturn({
                    data: [
                        {
                            customerId: customer.id,
                            deviceId: device.id,
                            reportedProblem: "Screen is cracked and touch is not responding.",
                            createdById: user.id,
                            createdAt: new Date(now.getTime() - 60 * 60 * 1000),
                            finishedAt: new Date(now.getTime() - 30 * 60 * 1000), // (only 1 Service Order active for the device)
                        },
                        {
                            customerId: customer.id,
                            deviceId: device.id,
                            reportedProblem: "Battery drains too fast.",
                            createdById: user.id,
                            createdAt: now,
                        },
                    ],
                });

                const newerServiceOrder = serviceOrders.find(
                    (so) => so.reportedProblem === "Battery drains too fast.",
                )!;

                const result = await serviceOrderRepository.list({
                    options: {
                        limit: 1,
                        customerId: null,
                        deviceId: null,
                        statuses: null,
                    },
                });

                expect(result).toHaveLength(1);
                expect(result[0].id).toBe(newerServiceOrder.id);
                expect(result[0].customerId).toBe(newerServiceOrder.customerId);
                expect(result[0].deviceId).toBe(newerServiceOrder.deviceId);
                expect(result[0].reportedProblem).toBe(newerServiceOrder.reportedProblem);
                expect(result[0].status).toBe(newerServiceOrder.status);
                expect(result[0].createdById).toBe(newerServiceOrder.createdById);
                expect(result[0].cancelledAt).toBeNull();
                expect(result[0].cancelReason).toBeNull();
                expect(result[0].finishedAt).toBeNull();
                expect(result[0].createdAt).toBeTruthy();
                expect(result[0].updatedAt).toBeNull();
            });

            it("should default to 100 when limit is not provided", async () => {
                await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const result = await serviceOrderRepository.list({
                    options: {
                        limit: null,
                        customerId: null,
                        deviceId: null,
                        statuses: null,
                    },
                });

                expect(result).toHaveLength(1);
            });

            it("should filter by customerId", async () => {
                // Two self-contained scenarios (user → SO each). The builder fits —
                // each scenario is a complete chain, no cross-scenario FK references.
                const target = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT", email: "user.target@example.com" })
                    .withCustomer({ email: "customer.target@example.com" })
                    .withDevice()
                    .withServiceOrder()
                    .build();

                await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT", email: "user.other@example.com" })
                    .withCustomer({ email: "customer.other@example.com" })
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const result = await serviceOrderRepository.list({
                    options: {
                        limit: null,
                        customerId: target.customer.id,
                        deviceId: null,
                        statuses: null,
                    },
                });

                expect(result).toHaveLength(1);
                expect(result[0].id).toBe(target.serviceOrder!.id);
                expect(result[0].customerId).toBe(target.customer.id);
            });

            it("should filter by deviceId", async () => {
                // One customer, two devices — the builder cannot model this (it creates
                // exactly one device per scenario). Builder handles the target scenario;
                // the second device + SO are direct creates under the same customer/user
                // so the filter difference is device-only.
                const target = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const otherDevice = await prisma.device.create({
                    data: {
                        customerId: target.customer.id,
                        type: "TABLET",
                        brand: "Apple",
                        model: "iPad",
                        color: "Gray",
                    },
                });

                await prisma.serviceOrder.create({
                    data: {
                        customerId: target.customer.id,
                        deviceId: otherDevice.id,
                        reportedProblem: "Other device SO",
                        createdById: target.user.id,
                    },
                });

                const result = await serviceOrderRepository.list({
                    options: {
                        limit: null,
                        customerId: null,
                        deviceId: target.device.id,
                        statuses: null,
                    },
                });

                expect(result).toHaveLength(1);
                expect(result[0].id).toBe(target.serviceOrder!.id);
                expect(result[0].deviceId).toBe(target.device.id);
            });

            it("should filter by statuses (in clause) and exclude non-matching statuses", async () => {
                // One customer, three devices (partial unique forces distinct devices for
                // concurrent active SOs). Builder handles the first; the other two devices
                // + SOs are direct creates under the same customer/user so the only
                // variation across rows is the status.
                const first = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_DELIVERY" })
                    .build();

                const device2 = await prisma.device.create({
                    data: {
                        customerId: first.customer.id,
                        type: "SMARTPHONE",
                        brand: "Apple",
                        model: "iPhone",
                        color: "White",
                    },
                });

                await prisma.serviceOrder.create({
                    data: {
                        customerId: first.customer.id,
                        deviceId: device2.id,
                        reportedProblem: "In maintenance SO",
                        createdById: first.user.id,
                        status: "IN_MAINTENANCE",
                    },
                });

                const device3 = await prisma.device.create({
                    data: {
                        customerId: first.customer.id,
                        type: "LAPTOP",
                        brand: "Dell",
                        model: "XPS",
                        color: "Silver",
                    },
                });

                await prisma.serviceOrder.create({
                    data: {
                        customerId: first.customer.id,
                        deviceId: device3.id,
                        reportedProblem: "Delivered SO",
                        createdById: first.user.id,
                        status: "DELIVERED",
                    },
                });

                const result = await serviceOrderRepository.list({
                    options: {
                        limit: null,
                        customerId: null,
                        deviceId: null,
                        statuses: ["AWAITING_DELIVERY", "IN_MAINTENANCE"],
                    },
                });

                expect(result).toHaveLength(2);
                expect(result.map((r) => r.status).sort()).toEqual(
                    ["AWAITING_DELIVERY", "IN_MAINTENANCE"],
                );
            });
        });

        describe("findDiagnosisById", () => {
            it("should return the diagnosis if a diagnosis with the given ID exists", async () => {
                const { user, serviceOrder, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const foundDiagnosis = await serviceOrderRepository.findDiagnosisById(diagnosis!.id);

                expect(foundDiagnosis).toBeTruthy();
                expect(foundDiagnosis?.id).toBe(diagnosis!.id);
                expect(foundDiagnosis?.serviceOrderId).toBe(serviceOrder!.id);
                expect(foundDiagnosis?.createdById).toBe(user.id);
                expect(foundDiagnosis?.result).toBeNull();
                expect(foundDiagnosis?.completedAt).toBeNull();
                expect(foundDiagnosis?.createdAt).toBeTruthy();
            });

            it("should return null if a diagnosis with the given ID does not exist", async () => {
                const diagnosis = await serviceOrderRepository.findDiagnosisById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(diagnosis).toBeNull();
            });
        });

        describe("findDiagnosisByServiceOrderId", () => {
            it("should return the diagnosis if a diagnosis with the given ID exists", async () => {
                const { user, serviceOrder, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const foundDiagnosis = await serviceOrderRepository.findDiagnosisByServiceOrderId(serviceOrder!.id);

                expect(foundDiagnosis).toBeTruthy();
                expect(foundDiagnosis?.id).toBe(diagnosis!.id);
                expect(foundDiagnosis?.serviceOrderId).toBe(serviceOrder!.id);
                expect(foundDiagnosis?.createdById).toBe(user.id);
                expect(foundDiagnosis?.result).toBeNull();
                expect(foundDiagnosis?.completedAt).toBeNull();
                expect(foundDiagnosis?.createdAt).toBeTruthy();
            });

            it("should return null if a diagnosis with the given ID does not exist", async () => {
                const diagnosis = await serviceOrderRepository.findDiagnosisByServiceOrderId("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(diagnosis).toBeNull();
            });
        });

        describe("findFindingById", () => {
            it("should return the finding if a finding with the given ID exists", async () => {
                const { user, diagnosis, findings } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .withFinding()
                    .build();

                const finding = await serviceOrderRepository.findFindingById(findings[0].id);

                expect(finding).toBeTruthy();
                expect(finding?.id).toBe(findings[0].id);
                expect(finding?.diagnosisId).toBe(diagnosis!.id);
                expect(finding?.createdById).toBe(user.id);
                expect(finding?.description).toBe("Battery capacity below expected level");
                expect(finding?.repairable).toBe(true);
                expect(finding?.createdAt).toBeTruthy();
                expect(finding?.updatedAt).toBeNull();
                expect(finding?.updatedById).toBeNull();
            });

            it("should return null if a finding with the given ID does not exist", async () => {
                const finding = await serviceOrderRepository.findFindingById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(finding).toBeNull();
            });
        });

        describe("countRepairableFindings", () => {
            it("should count only repairable findings for the given diagnosis", async () => {
                const { diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .withFinding({ description: "Battery capacity below expected level", repairable: true })
                    .withFinding({ description: "Screen is deeply scratched", repairable: true })
                    .withFinding({ description: "Motherboard corrosion", repairable: false })
                    .build();

                const count = await serviceOrderRepository.countRepairableFindings(diagnosis!.id);

                expect(count).toBe(2);
            });

            it("should use the transaction client when provided", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                let countInsideTransaction: number | undefined;

                await expect(
                    prisma.$transaction(async (tx) => {
                        await tx.finding.createMany({
                            data: [
                                {
                                    diagnosisId: diagnosis!.id,
                                    createdById: user.id,
                                    description: "Battery capacity below expected level",
                                    repairable: true,
                                },
                                {
                                    diagnosisId: diagnosis!.id,
                                    createdById: user.id,
                                    description: "Motherboard corrosion",
                                    repairable: false,
                                },
                            ],
                        });

                        countInsideTransaction = await serviceOrderRepository.countRepairableFindings(
                            diagnosis!.id,
                            tx,
                        );

                        throw new Error("rollback");
                    }),
                ).rejects.toThrow("rollback");

                expect(countInsideTransaction).toBe(1);

                const countAfterRollback = await serviceOrderRepository.countRepairableFindings(
                    diagnosis!.id,
                    prisma,
                );

                expect(countAfterRollback).toBe(0);

                const totalFindings = await prisma.finding.count();
                expect(totalFindings).toBe(0);
            });

            it("should return 0 when the diagnosis does not exist", async () => {
                const count = await serviceOrderRepository.countRepairableFindings("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(count).toBe(0);
            });
        });

        describe("listFindingsByDiagnosisId", () => {
            it("should return findings ordered by creation date ascending", async () => {
                const { user, diagnosis } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_DIAGNOSIS" })
                    .withDiagnosis()
                    .build();

                const now = new Date();

                const findings = await prisma.finding.createManyAndReturn({
                    data: [
                        {
                            diagnosisId: diagnosis!.id,
                            createdById: user.id,
                            description: "Motherboard corrosion",
                            repairable: false,
                            createdAt: new Date(now.getTime() - 60 * 60 * 1000),
                        },
                        {
                            diagnosisId: diagnosis!.id,
                            createdById: user.id,
                            description: "Battery capacity below expected level",
                            repairable: true,
                            createdAt: now,
                        },
                    ],
                });

                const olderFinding = findings.find((f) => f.description === "Motherboard corrosion")!;
                const newerFinding = findings.find((f) => f.description === "Battery capacity below expected level")!;

                const result = await serviceOrderRepository.listFindingsByDiagnosisId({
                    diagnosisId: diagnosis!.id
                });

                expect(result).toHaveLength(2);
                expect(result[0].id).toBe(olderFinding.id);
                expect(result[0].description).toBe("Motherboard corrosion");
                expect(result[1].id).toBe(newerFinding.id);
                expect(result[1].description).toBe("Battery capacity below expected level");
            });

            it("should return an empty array when the diagnosis has no findings", async () => {
                const findings = await serviceOrderRepository.listFindingsByDiagnosisId({
                    diagnosisId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa"
                });

                expect(findings).toEqual([]);
            });
        });

        describe("findQuoteById", () => {
            it("should return the quote if a quote with the given ID exists", async () => {
                const { user, serviceOrder, diagnosis, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote()
                    .build();

                const quoteId = quotes[0]!.id;

                const foundQuote = await serviceOrderRepository.findQuoteById(quoteId);

                expect(foundQuote).toBeTruthy();
                expect(foundQuote?.id).toBe(quoteId);
                expect(foundQuote?.serviceOrderId).toBe(serviceOrder!.id);
                expect(foundQuote?.diagnosisId).toBe(diagnosis!.id);
                expect(foundQuote?.createdById).toBe(user.id);
                expect(foundQuote?.status).toBe("DRAFT");
                expect(foundQuote?.submittedAt).toBeNull();
                expect(foundQuote?.respondedAt).toBeNull();
                expect(foundQuote?.createdAt).toBeTruthy();
                expect(foundQuote?.updatedAt).toBeNull();
            });

            it("should return null if a quote with the given ID does not exist", async () => {
                const quote = await serviceOrderRepository.findQuoteById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(quote).toBeNull();
            });
        });

        describe("listQuotesByServiceOrderId", () => {
            it("should return quotes ordered by creation date ascending", async () => {
                const { serviceOrder, quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote({ status: "SUPERSEDED" })
                    .withQuote({ status: "DRAFT" })
                    .build();

                const result = await serviceOrderRepository.listQuotesByServiceOrderId({
                    serviceOrderId: serviceOrder!.id,
                });

                expect(result).toHaveLength(2);
                expect(result[0].id).toBe(quotes[0]!.id);
                expect(result[0].status).toBe("SUPERSEDED");
                expect(result[1].id).toBe(quotes[1]!.id);
                expect(result[1].status).toBe("DRAFT");
            });

            it("should return an empty array when the service order has no quotes", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .build();

                const result = await serviceOrderRepository.listQuotesByServiceOrderId({
                    serviceOrderId: serviceOrder!.id,
                });

                expect(result).toEqual([]);
            });

            it("should return an empty array when the service order does not exist", async () => {
                const result = await serviceOrderRepository.listQuotesByServiceOrderId({
                    serviceOrderId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                });

                expect(result).toEqual([]);
            });
        });

        describe("findQuoteItemById", () => {
            it("should return the quote item with its components if the given ID exists", async () => {
                const { user, findings, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true })
                    .withQuote()
                    .withQuoteItem({
                        findingIndex: 0, // link the first finding to the quote item
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                            { type: "LABOR", description: "Battery replacement labor", quantity: 1, unitPrice: 20 },
                        ],
                    })
                    .build();

                const quoteItemId = quoteItems[0].id;

                const result = await serviceOrderRepository.findQuoteItemById(quoteItemId);

                expect(result).toBeTruthy();
                expect(result?.id).toBe(quoteItemId);
                expect(result?.quoteId).toBe(quoteItems[0].quoteId);
                expect(result?.findingId).toBe(findings[0].id);
                expect(result?.description).toBe("Battery replacement");
                expect(result?.decision).toBe("PENDING");
                expect(result?.createdById).toBe(user.id);
                expect(result?.createdAt).toBeTruthy();
                expect(result?.updatedById).toBeNull();
                expect(result?.updatedAt).toBeNull();
                expect(result?.quoteItemComponents).toHaveLength(2);

                const partComponent = result?.quoteItemComponents.find((c) => c.type === "PART");
                expect(partComponent).toBeTruthy();
                expect(partComponent?.description).toBe("Battery");
                expect(partComponent?.quantity).toBe(1);
                expect(partComponent?.unitPrice.toString()).toBe("80");

                const laborComponent = result?.quoteItemComponents.find((c) => c.type === "LABOR");
                expect(laborComponent).toBeTruthy();
                expect(laborComponent?.description).toBe("Battery replacement labor");
                expect(laborComponent?.quantity).toBe(1);
                expect(laborComponent?.unitPrice.toString()).toBe("20");
            });

            it("should return null if a quote item with the given ID does not exist", async () => {
                const result = await serviceOrderRepository.findQuoteItemById("0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa");

                expect(result).toBeNull();
            });
        });

        describe("listQuoteItemsByQuoteId", () => {
            it("should return quote items ordered by creation date ascending", async () => {
                const { quotes, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true, description: "Battery issue" })
                    .withFinding({ repairable: true, description: "Screen issue" })
                    .withQuote()
                    .withQuoteItem({
                        findingIndex: 0,
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                        ],
                    })
                    .withQuoteItem({
                        findingIndex: 1,
                        description: "Screen replacement",
                        components: [
                            { type: "PART", description: "Screen", quantity: 1, unitPrice: 120 },
                        ],
                    })
                    .build();

                const result = await serviceOrderRepository.listQuoteItemsByQuoteId({
                    quoteId: quotes[0]!.id,
                });

                expect(result).toHaveLength(2);
                expect(result[0].id).toBe(quoteItems[0].id);
                expect(result[0].description).toBe("Battery replacement");
                expect(result[1].id).toBe(quoteItems[1].id);
                expect(result[1].description).toBe("Screen replacement");
            });

            it("should return an empty array when the quote has no items", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote()
                    .build();

                const result = await serviceOrderRepository.listQuoteItemsByQuoteId({
                    quoteId: quotes[0]!.id,
                });

                expect(result).toEqual([]);
            });

            it("should return an empty array when the quote does not exist", async () => {
                const result = await serviceOrderRepository.listQuoteItemsByQuoteId({
                    quoteId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                });

                expect(result).toEqual([]);
            });
        });

        describe("listQuoteItemsWithComponentsByQuoteId", () => {
            it("should return all quote items with their components ordered by creation date ascending", async () => {
                const { user, findings, quotes, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withFinding({ repairable: true, description: "Battery issue" })
                    .withFinding({ repairable: true, description: "Screen issue" })
                    .withQuote()
                    .withQuoteItem({
                        findingIndex: 0,
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                            { type: "LABOR", description: "Battery replacement labor", quantity: 1, unitPrice: 20 },
                        ],
                    })
                    .withQuoteItem({
                        findingIndex: 1,
                        description: "Screen replacement",
                        components: [
                            { type: "PART", description: "Screen", quantity: 1, unitPrice: 120 },
                        ],
                    })
                    .build();

                const quoteId = quotes[0].id;

                const result = await serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId({ quoteId });

                expect(result).toHaveLength(2);

                // Assert 1: Battery replacement (created first)
                expect(result[0].id).toBe(quoteItems[0].id);
                expect(result[0].quoteId).toBe(quoteId);
                expect(result[0].findingId).toBe(findings[0].id);
                expect(result[0].description).toBe("Battery replacement");
                expect(result[0].decision).toBe("PENDING");
                expect(result[0].createdById).toBe(user.id);
                expect(result[0].quoteItemComponents).toHaveLength(2);

                const batteryPart = result[0].quoteItemComponents.find((c) => c.type === "PART");
                expect(batteryPart?.description).toBe("Battery");
                expect(batteryPart?.quantity).toBe(1);
                expect(batteryPart?.unitPrice.toString()).toBe("80");

                const batteryLabor = result[0].quoteItemComponents.find((c) => c.type === "LABOR");
                expect(batteryLabor?.description).toBe("Battery replacement labor");
                expect(batteryLabor?.unitPrice.toString()).toBe("20");

                // Assert 2: Screen replacement (created second)
                expect(result[1].id).toBe(quoteItems[1].id);
                expect(result[1].findingId).toBe(findings[1].id);
                expect(result[1].description).toBe("Screen replacement");
                expect(result[1].quoteItemComponents).toHaveLength(1);
                expect(result[1].quoteItemComponents[0].unitPrice.toString()).toBe("120");
            });

            it("should return an empty array when the quote has no items", async () => {
                const { quotes } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withDiagnosis()
                    .withQuote()
                    .build();

                const result = await serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId({
                    quoteId: quotes[0]!.id,
                });

                expect(result).toEqual([]);
            });

            it("should return an empty array when the quote does not exist", async () => {
                const result = await serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId({
                    quoteId: "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                });

                expect(result).toEqual([]);
            });
        });

        describe("listOutboxQuoteUnconsumed", () => {
            it("should return unconsumed outbox quote records ordered by creation date ascending", async () => {
                const now = new Date();
                const olderQuoteId = randomUUID();
                const newerQuoteId = randomUUID();

                // Since "outbox_quotes" has no FK, I opted to perform direct inserts into the table
                const records = await prisma.outboxQuote.createManyAndReturn({
                    data: [
                        {
                            quoteId: olderQuoteId,
                            eventType: "public.quotes.submission_requested",
                            action: "UPDATE",
                            beforeState: { status: "DRAFT", submission_requested_by: null },
                            afterState: { status: "SUBMISSION_PENDING", submission_requested_by: "uuid-user-1" },
                            createdAt: new Date(now.getTime() - 60_000),
                        },
                        {
                            quoteId: newerQuoteId,
                            eventType: "public.quotes.submission_requested",
                            action: "UPDATE",
                            beforeState: { status: "DRAFT", submission_requested_by: null },
                            afterState: { status: "SUBMISSION_PENDING", submission_requested_by: "uuid-user-2" },
                            createdAt: now,
                        },
                    ],
                });

                const olderRecord = records.find((r) => r.quoteId === olderQuoteId)!;
                const newerRecord = records.find((r) => r.quoteId === newerQuoteId)!;

                const unconsumed = await serviceOrderRepository.listOutboxQuoteUnconsumed();

                expect(unconsumed).toHaveLength(2);
                expect(unconsumed[0].id).toBe(olderRecord.id);
                expect(unconsumed[1].id).toBe(newerRecord.id);

                expect(unconsumed[0].eventType).toBe("public.quotes.submission_requested");
                expect(unconsumed[0].action).toBe("UPDATE");
                expect(unconsumed[0].beforeState).toEqual({
                    status: "DRAFT",
                    submission_requested_by: null,
                });
                expect(unconsumed[0].afterState).toEqual({
                    status: "SUBMISSION_PENDING",
                    submission_requested_by: "uuid-user-1",
                });
                expect(unconsumed[0].consumedAt).toBeNull();
            });

            it("should return an empty array when there are no unconsumed outbox records", async () => {
                const unconsumed = await serviceOrderRepository.listOutboxQuoteUnconsumed();

                expect(unconsumed).toEqual([]);
            });

            it("should exclude consumed records", async () => {
                await prisma.outboxQuote.create({
                    data: {
                        quoteId: randomUUID(),
                        eventType: "public.quotes.submission_requested",
                        action: "UPDATE",
                        consumedAt: new Date(),
                    },
                });

                const unconsumed = await serviceOrderRepository.listOutboxQuoteUnconsumed();

                expect(unconsumed).toEqual([]);
            });
        });

        describe("findQuoteEmailPayloadById", () => {
            // Prisma.Decimal serializes with variable precision, while numeric(10,2)::text
            // in SQL always returns 2 decimal places. Normalize both to keep toEqual honest.
            const price = (unitPrice: unknown) =>
                Number(unitPrice).toFixed(2);

            it("should return the full payload for a quote with diagnosis, findings, items and components", async () => {
                const { customer, device, serviceOrder, diagnosis, findings, quotes, quoteItems } =
                    await new ServiceOrderBuilder(prisma)
                        .withUser({ role: "ATTENDANT" })
                        .withCustomer({ firstName: "Jane", lastName: "Doe", email: "jane@example.com" })
                        .withDevice({ type: "SMARTPHONE", brand: "Samsung", model: "Galaxy S23", color: "Black", serialNumber: "SN-123" })
                        .withServiceOrder({ status: "AWAITING_QUOTE", reportedProblem: "Screen is cracked" })
                        .withDiagnosis({ result: "FAULT_FOUND" })
                        .withFinding({ description: "Battery is degraded", repairable: true })
                        .withFinding({ description: "Motherboard corrosion", repairable: false })
                        .withQuote({ status: "DRAFT" })
                        .withQuoteItem({
                            findingIndex: 0,
                            description: "Battery replacement",
                            components: [
                                { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                                { type: "LABOR", description: "Replacement labor", quantity: 1, unitPrice: 20 },
                            ],
                        })
                        .withQuoteItem({
                            findingIndex: 1,
                            description: "Motherboard inspection",
                            components: [
                                { type: "LABOR", description: "Inspection", quantity: 1, unitPrice: 50 },
                            ],
                        })
                        .build();

                const quoteId = quotes[0]!.id;

                const payload = await serviceOrderRepository.findQuoteEmailPayloadById(quoteId);

                expect(payload).not.toBeNull();

                // Customer
                expect(payload?.customer).toEqual({
                    id: customer.id,
                    firstName: customer.firstName,
                    lastName: customer.lastName,
                    email: customer.email,
                });

                // Device
                expect(payload?.device).toEqual({
                    id: device.id,
                    type: device.type,
                    brand: device.brand,
                    model: device.model,
                    color: device.color,
                    serialNumber: device.serialNumber,
                });

                // Service order
                expect(payload?.serviceOrder).toMatchObject({
                    id: serviceOrder!.id,
                    reportedProblem: serviceOrder!.reportedProblem,
                    status: serviceOrder!.status,
                });

                // Diagnosis
                expect(payload?.serviceOrder.diagnosis).not.toBeNull();
                expect(payload?.serviceOrder.diagnosis).toMatchObject({
                    id: diagnosis!.id,
                    result: diagnosis!.result,
                });

                // Findings
                expect(payload?.serviceOrder.diagnosis?.findings).toEqual([
                    {
                        id: findings[0].id,
                        description: findings[0].description,
                        repairable: findings[0].repairable,
                    },
                    {
                        id: findings[1].id,
                        description: findings[1].description,
                        repairable: findings[1].repairable,
                    },
                ]);

                // Quote items
                const [item1, item2] = quoteItems;

                expect(payload?.serviceOrder.quoteItems).toEqual([
                    {
                        id: item1.id,
                        description: item1.description,
                        findingId: findings[0].id,
                        components: [
                            {
                                id: item1.components[0].id,
                                type: item1.components[0].type,
                                description: item1.components[0].description,
                                quantity: item1.components[0].quantity,
                                unitPrice: price(item1.components[0].unitPrice),
                            },
                            {
                                id: item1.components[1].id,
                                type: item1.components[1].type,
                                description: item1.components[1].description,
                                quantity: item1.components[1].quantity,
                                unitPrice: price(item1.components[1].unitPrice),
                            },
                        ],
                    },
                    {
                        id: item2.id,
                        description: item2.description,
                        findingId: findings[1].id,
                        components: [
                            {
                                id: item2.components[0].id,
                                type: item2.components[0].type,
                                description: item2.components[0].description,
                                quantity: item2.components[0].quantity,
                                unitPrice: price(item2.components[0].unitPrice),
                            },
                        ],
                    },
                ]);
            });

            it("should return null when the quote does not exist", async () => {
                const payload = await serviceOrderRepository.findQuoteEmailPayloadById(
                    "0c6f9075-b4f9-46fb-bd17-f8659cfbd6aa",
                );

                expect(payload).toBeNull();
            });
        });

        describe("listDecidedQuoteItemsByServiceOrderId", () => {
            it("should return an empty array when the service order has no DECIDED quote", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_QUOTE" })
                    .withQuote({ status: "DRAFT" })
                    .withQuoteItem({
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                        ],
                    })
                    .withQuoteItem({
                        description: "Screen replacement",
                        components: [
                            { type: "PART", description: "Screen", quantity: 1, unitPrice: 120 },
                        ],
                    })
                    .build();

                const result = await serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId(
                    serviceOrder!.id,
                );

                expect(result).toEqual([]);
            });

            it("should return an empty array when the DECIDED quote has no items", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .build();

                const result = await serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId(
                    serviceOrder!.id,
                );

                expect(result).toEqual([]);
            });

            it("should return the DECIDED quote items ordered by creation date ascending", async () => {
                const { serviceOrder, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({
                        description: "Battery replacement",
                        components: [
                            { type: "PART", description: "Battery", quantity: 1, unitPrice: 80 },
                        ],
                    })
                    .withQuoteItem({
                        description: "Screen replacement",
                        components: [
                            { type: "PART", description: "Screen", quantity: 1, unitPrice: 120 },
                        ],
                    })
                    .build();

                const result = await serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId(
                    serviceOrder!.id,
                );

                expect(result).toHaveLength(2);
                expect(result[0].id).toBe(quoteItems[0].id);
                expect(result[0].description).toBe("Battery replacement");
                expect(result[0].quoteId).toBe(quoteItems[0].quoteId);
                expect(result[1].id).toBe(quoteItems[1].id);
                expect(result[1].description).toBe("Screen replacement");
                expect(result[1].quoteId).toBe(quoteItems[1].quoteId);
            });
        });

        describe("findServiceExecutionWithItemsById", () => {
            it("should return null when the service execution does not exist", async () => {
                const result = await serviceOrderRepository.findServiceExecutionWithItemsById(
                    "00000000-0000-0000-0000-000000000000",
                );

                expect(result).toBeNull();
            });

            it("should return the service execution with its executed items", async () => {
                const { user, serviceOrder, quoteItems, serviceExecution, executedItems } =
                    await new ServiceOrderBuilder(prisma)
                        .withUser({ role: "TECHNICIAN" })
                        .withCustomer()
                        .withDevice()
                        .withServiceOrder({ status: "AWAITING_MAINTENANCE" })
                        .withQuote({
                            status: "DECIDED",
                            submittedAt: new Date(),
                            respondedAt: new Date(),
                        })
                        .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                        .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                        .withExecutedItem({ quoteItemIndex: 0 })
                        .withExecutedItem({ quoteItemIndex: 1 })
                        .build();

                const result = await serviceOrderRepository.findServiceExecutionWithItemsById(
                    serviceExecution!.id,
                );

                expect(result).not.toBeNull();
                expect(result?.id).toBe(serviceExecution!.id);
                expect(result?.serviceOrderId).toBe(serviceOrder!.id);
                expect(result?.performedById).toBe(user.id);
                expect(result?.startedAt).toBeTruthy();
                expect(result?.completedAt).toBeNull();
                expect(result?.executedItems).toHaveLength(2);

                const executedItemIds = result!.executedItems.map((i) => i.id).sort();
                const expectedIds = executedItems.map((i) => i.id).sort();
                expect(executedItemIds).toEqual(expectedIds);

                const executedQuoteItemIds = result!.executedItems.map((i) => i.quoteItemId).sort();
                const expectedQuoteItemIds = [quoteItems[0]!.id, quoteItems[1]!.id].sort();
                expect(executedQuoteItemIds).toEqual(expectedQuoteItemIds);
            });
        });

        describe("listServiceExecutionWithItemsByServiceOrderId", () => {
            it("should return an empty array when the service order has no executions", async () => {
                const { serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .build();

                const result = await serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId({
                    serviceOrderId: serviceOrder!.id,
                });

                expect(result).toEqual([]);
            });

            it("should return executions with their executed items ordered by startedAt ascending", async () => {
                // Builder covers the base chain (user/customer/device/SO/quote/quoteItems).
                // The two executions are created directly because startedAt ordering is
                // the point of this test, and the builder's ServiceExecutionOptions does
                // not expose startedAt (DB defaults to now()).
                const { user, serviceOrder, quoteItems } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "TECHNICIAN" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder({ status: "IN_MAINTENANCE" })
                    .withQuote({
                        status: "DECIDED",
                        submittedAt: new Date(),
                        respondedAt: new Date(),
                    })
                    .withQuoteItem({ description: "Battery replacement", decision: "APPROVED" })
                    .withQuoteItem({ description: "Screen replacement", decision: "APPROVED" })
                    .build();

                const now = new Date();

                // Insert newer first, older second — forces orderBy to actually sort.
                const newerExecution = await prisma.serviceExecution.create({
                    data: {
                        serviceOrderId: serviceOrder!.id,
                        performedById: user.id,
                        startedAt: new Date(now.getTime() + 60 * 60 * 1000),
                        executedItems: {
                            create: [{ quoteItemId: quoteItems[1]!.id }],
                        },
                    },
                });

                const olderExecution = await prisma.serviceExecution.create({
                    data: {
                        serviceOrderId: serviceOrder!.id,
                        performedById: user.id,
                        startedAt: now,
                        executedItems: {
                            create: [{ quoteItemId: quoteItems[0]!.id }],
                        },
                    },
                });

                const result = await serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId({
                    serviceOrderId: serviceOrder!.id,
                });

                expect(result).toHaveLength(2);
                expect(result[0].id).toBe(olderExecution.id);
                expect(result[0].executedItems).toHaveLength(1);
                expect(result[0].executedItems[0].quoteItemId).toBe(quoteItems[0]!.id);
                expect(result[1].id).toBe(newerExecution.id);
                expect(result[1].executedItems).toHaveLength(1);
                expect(result[1].executedItems[0].quoteItemId).toBe(quoteItems[1]!.id);
            });
        });

        describe("listServiceOrdersStatusHistoryByServiceOrderId", () => {
            it("should return the status history ordered by creation date ascending", async () => {
                const { user, serviceOrder } = await new ServiceOrderBuilder(prisma)
                    .withUser({ role: "ATTENDANT" })
                    .withCustomer()
                    .withDevice()
                    .withServiceOrder()
                    .build();

                const now = new Date();

                const created = await prisma.serviceOrderStatusHistory.createManyAndReturn({
                    data: [
                        {
                            serviceOrderId: serviceOrder!.id,
                            fromStatus: "AWAITING_APPROVAL",
                            toStatus: "AWAITING_MAINTENANCE",
                            changeSource: "USER",
                            changedById: user.id,
                            createdAt: new Date(now.getTime() + 60 * 60 * 1000),
                        },
                        {
                            serviceOrderId: serviceOrder!.id,
                            fromStatus: null,
                            toStatus: "WAITING_DIAGNOSIS",
                            changeSource: "USER",
                            changedById: user.id,
                            createdAt: now,
                        },
                    ],
                });

                const older = created.find((h) => h.toStatus === "WAITING_DIAGNOSIS")!;
                const newer = created.find((h) => h.toStatus === "AWAITING_MAINTENANCE")!;

                const result = await serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId({
                    serviceOrderId: serviceOrder!.id,
                });

                expect(result).toHaveLength(2);
                expect(result[0].id).toBe(older.id);
                expect(result[0].fromStatus).toBeNull();
                expect(result[0].toStatus).toBe("WAITING_DIAGNOSIS");
                expect(result[1].id).toBe(newer.id);
                expect(result[1].fromStatus).toBe("AWAITING_APPROVAL");
                expect(result[1].toStatus).toBe("AWAITING_MAINTENANCE");
            });

            it("should return an empty array when the service order does not exist", async () => {
                const result = await serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId({
                    serviceOrderId: "00000000-0000-0000-0000-000000000000",
                });

                expect(result).toEqual([]);
            });
        });
    });
}); 