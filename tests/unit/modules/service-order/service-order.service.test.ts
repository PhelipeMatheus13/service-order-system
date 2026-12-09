// (Node built‑ins)
import { beforeEach, describe, expect, it, vi } from "vitest";
// (Types)
import {
    CreateServiceOrderInput,
    ServiceOrderRecord,
    ListServiceOrdersInput,
    CancelServiceOrderInput,
    StartDiagnosisInput,
    DiagnosisRecord,
    CreateFindingInput,
    FindingRecord,
    UpdateFindingInput,
    CompleteDiagnosisInput,
    QuoteRecord,
    CreateQuoteInput,
    CreateQuoteItemAndComponentsInput,
    QuoteItemWithComponents,
    ListFidingsByDiagnosisId,
    ListQuotesByServiceOrderIdInput,
    ListQuoteItemsWithComponentsByQuoteIdInput,
    UpdateQuoteItemAndComponentsInput,
    RequestQuoteSubmissionInput,
    ReviseQuoteInput,
    QuoteItemRecord,
    QuoteDecisionInput,
    CreatePreApprovedServiceOrderInput,
    CreatePreApprovedQuoteItemAndComponentsInput,
    FinalizePreApprovedQuoteInput,
    CreateServiceExecutionWithItemsInput,
    ServiceExecutionWithItems,
    CompleteServiceExecutionItemsInput,
    DeliverServiceOrderInput,
    ServiceOrderStatusHistoryRecord,
    ListServiceOrdersStatusHistoryByServiceOrderIdInput,
    ListServiceExecutionWithItemsByServiceOrderIdInput,
} from "../../../../src/modules/service-order/service-order.types.js";
// (shared)
import { getPrisma } from "../../../../src/shared/config/database.js";
import { isForeignKeyConstraintOn, isUniqueConstraintOn, isNotFoundError } from "../../../../src/shared/utils/prisma-error.js";
// (local modules)
import serviceOrderService from "../../../../src/modules/service-order/service-order.service.js";
import serviceOrderRepository from "../../../../src/modules/service-order/service-order.repository.js";
import { Prisma } from "../../../../src/generated/prisma/client.js";

vi.mock("../../../../src/shared/config/database.js");
vi.mock("../../../../src/shared/utils/prisma-error.js");
vi.mock("../../../../src/modules/service-order/service-order.repository.js");


describe("Service Order Service (Unit)", () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    describe("createServiceOrder", () => {
        const validInput: CreateServiceOrderInput = {
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            createdById: "uuid-user-123",
        };

        const mockServiceOrderRecord = {
            id: "uuid-service-order-123",
            customerId: "uuid-customer-123",
            deviceId: validInput.deviceId,
            reportedProblem: validInput.reportedProblem,
            status: "WAITING_DIAGNOSIS",
            createdById: validInput.createdById,
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const setupCreateServiceOrderMocks = () => {
            const tx = {} as any;

            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.create).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: null,
                toStatus: "WAITING_DIAGNOSIS",
                changeSource: "USER",
                changedById: validInput.createdById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw NOT_FOUND if repository returns null", async () => {
            setupCreateServiceOrderMocks();
            vi.mocked(serviceOrderRepository.create).mockResolvedValue(null);

            await expect(serviceOrderService.createServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    code: "NOT_FOUND",
                    message: "Device not found",
                });

            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should throw UNAUTHORIZED if created_by foreign key constraint is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.createServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    code: "USER_NOT_FOUND",
                    message: "Authenticated user no longer exists",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should throw CONFLICT if the device already has an active service order", async () => {
            const dbError = new Error("Unique constraint failed");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockImplementation(
                (_error, field) => field === "device_id",
            );

            await expect(serviceOrderService.createServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    code: "CONFLICT",
                    message: "This device already has an active service order",
                });

            expect(isUniqueConstraintOn).toHaveBeenCalledWith(dbError, "device_id");
        });

        it("should propagate error when creating the status history fails", async () => {
            const { tx } = setupCreateServiceOrderMocks();
            const error = new Error("History creation failed");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.createServiceOrder(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.create).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: null,
                    toStatus: "WAITING_DIAGNOSIS",
                    changeSource: "USER",
                    changedById: validInput.createdById,
                },
                tx,
            );
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw error; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createServiceOrder(validInput))
                .rejects.toThrow(error);
        });

        it("should create service order and status history in a transaction", async () => {
            const { tx } = setupCreateServiceOrderMocks();

            const result = await serviceOrderService.createServiceOrder(validInput);

            expect(serviceOrderRepository.create).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: null,
                    toStatus: "WAITING_DIAGNOSIS",
                    changeSource: "USER",
                    changedById: validInput.createdById,
                },
                tx,
            );
            expect(result).toBe(mockServiceOrderRecord);
        });
    });

    describe("getServiceOrderById", () => {
        const serviceOrderId = "uuid-123";

        it("should throw if serviceOrderRepository.findById fails", async () => {
            vi.mocked(serviceOrderRepository).findById.mockRejectedValue(new Error("fake error"));

            await expect(serviceOrderService.getServiceOrderById(serviceOrderId))
                .rejects.toThrow("fake error");
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository).findById.mockResolvedValue(null);

            await expect(serviceOrderService.getServiceOrderById(serviceOrderId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    code: "NOT_FOUND",
                    message: "Service order not found",
                });
        });

        it("should return service order", async () => {
            const mockServiceOrderRecord = {
                id: serviceOrderId,
                customerId: "uuid-customer-123",
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
                status: "WAITING_DIAGNOSIS",
                createdById: "uuid-user-123",
                cancelledAt: null,
                cancelReason: null,
                finishedAt: null,
                createdAt: new Date(),
                updatedAt: null,
            } as ServiceOrderRecord;

            vi.mocked(serviceOrderRepository).findById.mockResolvedValue(mockServiceOrderRecord);

            const result = await serviceOrderService.getServiceOrderById(serviceOrderId);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(serviceOrderId);
            expect(result).toEqual(mockServiceOrderRecord);
        });
    });

    describe("listServiceOrders", () => {
        const input: ListServiceOrdersInput = {
            options: {
                limit: 1,
                customerId: null,
                deviceId: null,
                statuses: null,
            },
        };

        it("should throw if serviceOrderRepository.list fails", async () => {
            vi.mocked(serviceOrderRepository).list.mockRejectedValue(new Error("fake error"));

            await expect(serviceOrderService.listServiceOrders(input))
                .rejects.toThrow("fake error");
        });

        it("should return service orders", async () => {
            const mockServiceOrders = [
                {
                    id: "uuid-service-order-123",
                    customerId: "uuid-customer-123",
                    deviceId: "uuid-device-123",
                    reportedProblem: "Screen is cracked and touch is not responding.",
                    status: "WAITING_DIAGNOSIS",
                    createdById: "uuid-user-123",
                    cancelledAt: null,
                    cancelReason: null,
                    finishedAt: null,
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ] as ServiceOrderRecord[];

            vi.mocked(serviceOrderRepository).list.mockResolvedValue(mockServiceOrders);

            const result = await serviceOrderService.listServiceOrders(input);

            expect(serviceOrderRepository.list).toHaveBeenCalledWith(input);
            expect(result).toEqual(mockServiceOrders);
        });
    });

    describe("cancelServiceOrder", () => {
        const validInput: CancelServiceOrderInput = {
            serviceOrderId: "uuid-service-order-123",
            reason: "Customer requested cancellation.",
            cancelById: "uuid-user-123",
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "WAITING_DIAGNOSIS",
            createdById: "uuid-user-123",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const setupCancelServiceOrderMocks = () => {
            const tx = {} as any;

            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.cancelServiceOrder).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: "WAITING_DIAGNOSIS",
                toStatus: "CANCELLED",
                changeSource: "USER",
                changedById: validInput.cancelById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should propagate error when findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.cancelServiceOrder(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.cancelServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    code: "NOT_FOUND",
                    message: "Service order not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if service order is already cancelled", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                cancelledAt: new Date(),
            });

            await expect(serviceOrderService.cancelServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    code: "CONFLICT",
                    message: "Service order is already cancelled",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if the current status does not allow cancellation", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "DELIVERED",
            });

            await expect(serviceOrderService.cancelServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    code: "CONFLICT",
                    message: "Service order cannot be cancelled in its current status",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if repository returns false (race condition)", async () => {
            const { tx } = setupCancelServiceOrderMocks();
            vi.mocked(serviceOrderRepository.cancelServiceOrder).mockResolvedValue(false);

            await expect(serviceOrderService.cancelServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    code: "CONFLICT",
                    message: "Service order could not be cancelled because its status changed",
                });

            expect(serviceOrderRepository.cancelServiceOrder).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should propagate error when createServiceOrderStatusHistory fails", async () => {
            const { tx } = setupCancelServiceOrderMocks();
            const error = new Error("History creation failed");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.cancelServiceOrder(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.cancelServiceOrder).toHaveBeenCalledWith(validInput, tx);
        });

        it("should cancel service order and create status history in a transaction", async () => {
            const { tx } = setupCancelServiceOrderMocks();

            await serviceOrderService.cancelServiceOrder(validInput);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.cancelServiceOrder).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: validInput.serviceOrderId,
                    fromStatus: "WAITING_DIAGNOSIS",
                    toStatus: "CANCELLED",
                    changeSource: "USER",
                    changedById: validInput.cancelById,
                },
                tx,
            );
        });
    });

    describe("startDiagnosis", () => {
        const validInput: StartDiagnosisInput = {
            serviceOrderId: "uuid-service-order-123",
            createdById: "uuid-user-123",
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "WAITING_DIAGNOSIS",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockDiagnosisRecord = {
            id: "uuid-diagnosis-123",
            serviceOrderId: validInput.serviceOrderId,
            createdById: validInput.createdById,
            result: null,
            completedById: null,
            completedAt: null,
            createdAt: new Date(),
        } as DiagnosisRecord;

        const setupCreateDiagnosisMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.createDiagnosis).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: validInput.serviceOrderId,
                fromStatus: "WAITING_DIAGNOSIS",
                toStatus: "IN_DIAGNOSIS",
                changeSource: "USER",
                changedById: validInput.createdById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if service order is not WAITING_DIAGNOSIS", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "IN_DIAGNOSIS",
            });

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is not waiting for diagnosis",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if status update fails (race condition)", async () => {
            const { tx } = setupCreateDiagnosisMocks();
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(false);

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer available to start diagnosis",
                });

            expect(serviceOrderRepository.createDiagnosis).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should throw UNAUTHORIZED if performed_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should throw NOT_FOUND if service_order_id foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "service_order_id",
            );

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "service_order_id");
        });

        it("should throw CONFLICT if a diagnosis already exists for the service order", async () => {
            const dbError = new Error("Unique constraint failed");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockImplementation(
                (_error, field) => field === "service_order_id",
            );

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "A diagnosis already exists for this service order",
                });

            expect(isUniqueConstraintOn).toHaveBeenCalledWith(dbError, "service_order_id");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw error; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toThrow(error);
        });

        it("should propagate error when createServiceOrderStatusHistory fails", async () => {
            const { tx } = setupCreateDiagnosisMocks();
            const error = new Error("History creation failed");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.startDiagnosis(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.createDiagnosis).toHaveBeenCalledWith(validInput, tx);
        });

        it("should create diagnosis and transition status in a transaction", async () => {
            const { tx } = setupCreateDiagnosisMocks();

            const result = await serviceOrderService.startDiagnosis(validInput);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.createDiagnosis).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: validInput.serviceOrderId,
                    expectedStatuses: ["WAITING_DIAGNOSIS"],
                    toStatus: "IN_DIAGNOSIS",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: validInput.serviceOrderId,
                    fromStatus: "WAITING_DIAGNOSIS",
                    toStatus: "IN_DIAGNOSIS",
                    changeSource: "USER",
                    changedById: validInput.createdById,
                },
                tx,
            );
            expect(result).toBe(mockDiagnosisRecord);
        });
    });

    describe("getDiagnosisById", () => {
        const diagnosisId = "uuid-diagnosis-123";

        it("should throw if serviceOrderRepository.findDiagnosisById fails", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockRejectedValue(new Error("fake error"));

            await expect(serviceOrderService.getDiagnosisById(diagnosisId))
                .rejects.toThrow("fake error");
        });

        it("should throw NOT_FOUND if diagnosis does not exist", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(null);

            await expect(serviceOrderService.getDiagnosisById(diagnosisId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Diagnosis not found",
                });
        });

        it("should return diagnosis", async () => {
            const mockDiagnosisRecord = {
                id: diagnosisId,
                serviceOrderId: "uuid-service-order-123",
                createdById: "uuid-user-123",
                result: null,
                completedById: null,
                completedAt: null,
                createdAt: new Date(),
            } as DiagnosisRecord;

            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);

            const result = await serviceOrderService.getDiagnosisById(diagnosisId);

            expect(serviceOrderRepository.findDiagnosisById).toHaveBeenCalledWith(diagnosisId);
            expect(result).toEqual(mockDiagnosisRecord);
        });
    });

    describe("getDiagnosisByServiceOrderId", () => {
        const serviceOrderId = "uuid-service-order-123";

        const mockServiceOrderRecord = {
            id: serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "WAITING_DIAGNOSIS",
            createdById: "uuid-user-123",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockDiagnosisRecord = {
            id: "uuid-diagnosis-123",
            serviceOrderId: serviceOrderId,
            createdById: "uuid-user-123",
            result: null,
            completedById: null,
            completedAt: null,
            createdAt: new Date(),
        } as DiagnosisRecord;

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.getDiagnosisByServiceOrderId(serviceOrderId))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.findDiagnosisByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.getDiagnosisByServiceOrderId(serviceOrderId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(serviceOrderRepository.findDiagnosisByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.findDiagnosisByServiceOrderId fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.findDiagnosisByServiceOrderId).mockRejectedValue(error);

            await expect(serviceOrderService.getDiagnosisByServiceOrderId(serviceOrderId))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if diagnosis does not exist for the service order", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.findDiagnosisByServiceOrderId).mockResolvedValue(null);

            await expect(serviceOrderService.getDiagnosisByServiceOrderId(serviceOrderId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Diagnosis not found",
                });
        });

        it("should return the diagnosis when both service order and diagnosis exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.findDiagnosisByServiceOrderId).mockResolvedValue(mockDiagnosisRecord);

            const result = await serviceOrderService.getDiagnosisByServiceOrderId(serviceOrderId);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(serviceOrderId);
            expect(serviceOrderRepository.findDiagnosisByServiceOrderId).toHaveBeenCalledWith(serviceOrderId);
            expect(result).toBe(mockDiagnosisRecord);
        });
    });

    describe("createFinding", () => {
        const validInput: CreateFindingInput = {
            diagnosisId: "uuid-diagnosis-123",
            createdById: "uuid-user-123",
            description: "Battery capacity below expected level",
            repairable: true,
        };

        const mockDiagnosisRecord = {
            id: validInput.diagnosisId,
            serviceOrderId: "uuid-service-order-123",
            createdById: "uuid-user-456",
            completedById: null,
            result: null,
            createdAt: new Date(),
            completedAt: null,
        } as DiagnosisRecord;

        const mockFindingRecord = {
            id: "uuid-finding-123",
            diagnosisId: validInput.diagnosisId,
            createdById: validInput.createdById,
            description: validInput.description,
            repairable: validInput.repairable,
            createdAt: new Date(),
            updatedAt: null,
            updatedById: null,
        } as FindingRecord;

        it("should throw if serviceOrderRepository.findDiagnosisById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockRejectedValue(error);

            await expect(serviceOrderService.createFinding(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if diagnosis does not exist", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(null);

            await expect(serviceOrderService.createFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Diagnosis not found",
                });

            expect(serviceOrderRepository.createFinding).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if diagnosis is already completed", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue({
                ...mockDiagnosisRecord,
                result: "FAULT_FOUND",
                completedAt: new Date(),
            });

            await expect(serviceOrderService.createFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Diagnosis already completed",
                });

            expect(serviceOrderRepository.createFinding).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if repository returns null (race condition)", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.createFinding).mockResolvedValue(null);

            await expect(serviceOrderService.createFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Finding can no longer be created in its current state",
                });
        });

        it("should throw UNAUTHORIZED if created_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.createFinding).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.createFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.createFinding).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createFinding(validInput))
                .rejects.toThrow(error);
        });

        it("should create finding successfully", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.createFinding).mockResolvedValue(mockFindingRecord);

            const result = await serviceOrderService.createFinding(validInput);

            expect(serviceOrderRepository.findDiagnosisById).toHaveBeenCalledWith(validInput.diagnosisId);
            expect(serviceOrderRepository.createFinding).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockFindingRecord);
        });
    });

    describe("updateFinding", () => {
        const validInput: UpdateFindingInput = {
            findingId: "uuid-finding-123",
            description: "Battery capacity critically below expected level",
            repairable: false,
            updatedById: "uuid-user-123",
        };

        const mockFindingRecord = {
            id: validInput.findingId,
            diagnosisId: "uuid-diagnosis-123",
            createdById: "uuid-user-456",
            description: "Battery capacity below expected level",
            repairable: true,
            createdAt: new Date(),
            updatedAt: null,
            updatedById: null,
        } as FindingRecord;

        const mockUpdatedFindingRecord = {
            ...mockFindingRecord,
            description: validInput.description,
            repairable: validInput.repairable,
            updatedById: validInput.updatedById,
            updatedAt: new Date(),
        } as FindingRecord;

        it("should throw if serviceOrderRepository.findFindingById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findFindingById).mockRejectedValue(error);

            await expect(serviceOrderService.updateFinding(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if finding does not exist", async () => {
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(null);

            await expect(serviceOrderService.updateFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Finding not found",
                });

            expect(serviceOrderRepository.updateFinding).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if repository returns null (race condition)", async () => {
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.updateFinding).mockResolvedValue(null);

            await expect(serviceOrderService.updateFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Finding can no longer be updated in its current state",
                });
        });

        it("should throw UNAUTHORIZED if updated_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.updateFinding).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "updated_by",
            );

            await expect(serviceOrderService.updateFinding(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "updated_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.updateFinding).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.updateFinding(validInput))
                .rejects.toThrow(error);
        });

        it("should update finding successfully", async () => {
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.updateFinding).mockResolvedValue(mockUpdatedFindingRecord);

            const result = await serviceOrderService.updateFinding(validInput);

            expect(serviceOrderRepository.findFindingById).toHaveBeenCalledWith(validInput.findingId);
            expect(serviceOrderRepository.updateFinding).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockUpdatedFindingRecord);
        });
    });

    describe("deleteFinding", () => {
        const findingId = "uuid-finding-123";

        const mockFindingRecord = {
            id: findingId,
            diagnosisId: "uuid-diagnosis-123",
            createdById: "uuid-user-456",
            description: "Battery capacity below expected level",
            repairable: true,
            createdAt: new Date(),
            updatedAt: null,
            updatedById: null,
        } as FindingRecord;

        it("should throw if serviceOrderRepository.findFindingById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findFindingById).mockRejectedValue(error);

            await expect(serviceOrderService.deleteFinding(findingId))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if finding does not exist", async () => {
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(null);

            await expect(serviceOrderService.deleteFinding(findingId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Finding not found",
                });

            expect(serviceOrderRepository.deleteFindingById).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if repository returns false (race condition)", async () => {
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.deleteFindingById).mockResolvedValue(false);

            await expect(serviceOrderService.deleteFinding(findingId))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Finding can no longer be deleted in its current state",
                });
        });

        it("should propagate error if repository throws an unknown error", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.deleteFindingById).mockRejectedValue(error);

            await expect(serviceOrderService.deleteFinding(findingId))
                .rejects.toThrow(error);
        });

        it("should delete finding successfully", async () => {
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(serviceOrderRepository.deleteFindingById).mockResolvedValue(true);

            await expect(serviceOrderService.deleteFinding(findingId))
                .resolves.toBeUndefined();

            expect(serviceOrderRepository.findFindingById).toHaveBeenCalledWith(findingId);
            expect(serviceOrderRepository.deleteFindingById).toHaveBeenCalledWith(findingId);
        });
    });

    describe("resolveStatusAfterDiagnosis", () => {
        it("should return AWAITING_QUOTE when result is FAULT_FOUND and there are repairable findings", () => {
            expect(serviceOrderService.resolveStatusAfterDiagnosis("FAULT_FOUND", 1)).toBe("AWAITING_QUOTE");
        });

        it("should return AWAITING_DELIVERY when result is FAULT_FOUND but no repairable findings", () => {
            expect(serviceOrderService.resolveStatusAfterDiagnosis("FAULT_FOUND", 0)).toBe("AWAITING_DELIVERY");
        });

        it("should return AWAITING_DELIVERY when result is NO_FAULT_FOUND", () => {
            expect(serviceOrderService.resolveStatusAfterDiagnosis("NO_FAULT_FOUND", 0)).toBe("AWAITING_DELIVERY");
            expect(serviceOrderService.resolveStatusAfterDiagnosis("NO_FAULT_FOUND", 5)).toBe("AWAITING_DELIVERY");
        });

        it("should return AWAITING_DELIVERY when result is INCONCLUSIVE", () => {
            expect(serviceOrderService.resolveStatusAfterDiagnosis("INCONCLUSIVE", 0)).toBe("AWAITING_DELIVERY");
            expect(serviceOrderService.resolveStatusAfterDiagnosis("INCONCLUSIVE", 5)).toBe("AWAITING_DELIVERY");
        });
    });

    describe("completeDiagnosis", () => {
        const validInput: CompleteDiagnosisInput = {
            diagnosisId: "uuid-diagnosis-123",
            result: "FAULT_FOUND",
            completedById: "uuid-user-123",
        };

        const mockDiagnosisRecord = {
            id: validInput.diagnosisId,
            serviceOrderId: "uuid-service-order-123",
            createdById: "uuid-user-456",
            completedById: null,
            result: null,
            createdAt: new Date(),
            completedAt: null,
        } as DiagnosisRecord;

        const mockCompletedDiagnosisRecord = {
            ...mockDiagnosisRecord,
            result: "FAULT_FOUND",
            completedById: validInput.completedById,
            completedAt: new Date(),
        } as DiagnosisRecord;

        const setupCompleteDiagnosisMocks = () => {
            const tx = {} as any;

            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.completeDiagnosis).mockResolvedValue(mockCompletedDiagnosisRecord);
            vi.mocked(serviceOrderRepository.countRepairableFindings).mockResolvedValue(1);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockDiagnosisRecord.serviceOrderId,
                fromStatus: "IN_DIAGNOSIS",
                toStatus: "AWAITING_QUOTE",
                changeSource: "USER",
                changedById: validInput.completedById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findDiagnosisById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockRejectedValue(error);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if diagnosis does not exist", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(null);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Diagnosis not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if diagnosis is already completed", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue({
                ...mockDiagnosisRecord,
                result: "NO_FAULT_FOUND",
                completedAt: new Date(),
            });

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Diagnosis already completed",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if repository returns null (race condition)", async () => {
            setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.completeDiagnosis).mockResolvedValue(null);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Diagnosis can no longer be completed in its current state",
                });

            expect(serviceOrderRepository.countRepairableFindings).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.countRepairableFindings fails", async () => {
            const error = new Error("fake error");
            setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.countRepairableFindings).mockRejectedValue(error);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toThrow(error);
        });

        it("should throw CONFLICT if updateServiceOrderStatus returns false (race condition)", async () => {
            setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(false);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer in diagnosis",
                });

            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.createServiceOrderStatusHistory fails", async () => {
            const error = new Error("fake error");
            setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toThrow(error);
        });

        it("should throw UNAUTHORIZED if completed_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.completeDiagnosis).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "completed_by",
            );

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "completed_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.completeDiagnosis).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.completeDiagnosis(validInput))
                .rejects.toThrow(error);
        });

        it("should complete diagnosis and move to AWAITING_QUOTE when there are repairable findings", async () => {
            const { tx } = setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.countRepairableFindings).mockResolvedValue(2);

            const result = await serviceOrderService.completeDiagnosis(validInput);

            expect(serviceOrderRepository.findDiagnosisById).toHaveBeenCalledWith(validInput.diagnosisId);
            expect(serviceOrderRepository.completeDiagnosis).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.countRepairableFindings).toHaveBeenCalledWith(mockDiagnosisRecord.id, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockDiagnosisRecord.serviceOrderId,
                    expectedStatuses: ["IN_DIAGNOSIS"],
                    toStatus: "AWAITING_QUOTE",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockDiagnosisRecord.serviceOrderId,
                    fromStatus: "IN_DIAGNOSIS",
                    toStatus: "AWAITING_QUOTE",
                    changeSource: "USER",
                    changedById: validInput.completedById,
                },
                tx,
            );
            expect(result).toBe(mockCompletedDiagnosisRecord);
        });

        it("should complete diagnosis and move to AWAITING_DELIVERY when there are no repairable findings", async () => {
            const { tx } = setupCompleteDiagnosisMocks();
            vi.mocked(serviceOrderRepository.countRepairableFindings).mockResolvedValue(0);

            const result = await serviceOrderService.completeDiagnosis(validInput);

            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockDiagnosisRecord.serviceOrderId,
                    expectedStatuses: ["IN_DIAGNOSIS"],
                    toStatus: "AWAITING_DELIVERY",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockDiagnosisRecord.serviceOrderId,
                    fromStatus: "IN_DIAGNOSIS",
                    toStatus: "AWAITING_DELIVERY",
                    changeSource: "USER",
                    changedById: validInput.completedById,
                },
                tx,
            );
            expect(result).toBe(mockCompletedDiagnosisRecord);
        });
    });

    describe("listFindingsByDiagnosisId", () => {
        const validInput: ListFidingsByDiagnosisId = {
            diagnosisId: "uuid-diagnosis-123"
        };

        const mockDiagnosisRecord = {
            id: validInput.diagnosisId,
            serviceOrderId: "uuid-service-order-123",
            createdById: "uuid-user-456",
            completedById: null,
            result: null,
            createdAt: new Date(),
            completedAt: null,
        } as DiagnosisRecord;

        const mockFindings = [
            {
                id: "uuid-finding-1",
                diagnosisId: validInput.diagnosisId,
                createdById: "uuid-user-456",
                description: "Battery capacity below expected level",
                repairable: true,
                createdAt: new Date("2026-01-01T10:00:00Z"),
                updatedAt: null,
                updatedById: null,
            },
            {
                id: "uuid-finding-2",
                diagnosisId: validInput.diagnosisId,
                createdById: "uuid-user-456",
                description: "Motherboard corrosion",
                repairable: false,
                createdAt: new Date("2026-01-01T11:00:00Z"),
                updatedAt: null,
                updatedById: null,
            },
        ] as FindingRecord[];

        it("should throw if serviceOrderRepository.findDiagnosisById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockRejectedValue(error);

            await expect(serviceOrderService.listFindingsByDiagnosisId(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if diagnosis does not exist", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(null);

            await expect(serviceOrderService.listFindingsByDiagnosisId(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Diagnosis not found",
                });

            expect(serviceOrderRepository.listFindingsByDiagnosisId).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.listFindingsByDiagnosisId fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.listFindingsByDiagnosisId).mockRejectedValue(error);

            await expect(serviceOrderService.listFindingsByDiagnosisId(validInput))
                .rejects.toThrow(error);
        });

        it("should return findings", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.listFindingsByDiagnosisId).mockResolvedValue(mockFindings);

            const result = await serviceOrderService.listFindingsByDiagnosisId(validInput);

            expect(serviceOrderRepository.findDiagnosisById).toHaveBeenCalledWith(validInput.diagnosisId);
            expect(serviceOrderRepository.listFindingsByDiagnosisId).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockFindings);
        });

        it("should return an empty array when the diagnosis has no findings", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.listFindingsByDiagnosisId).mockResolvedValue([]);

            const result = await serviceOrderService.listFindingsByDiagnosisId(validInput);

            expect(result).toEqual([]);
        });
    });

    describe("createQuote", () => {
        const validInput: CreateQuoteInput = {
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            createdById: "uuid-user-123",
        };

        const mockDiagnosisRecord = {
            id: validInput.diagnosisId,
            serviceOrderId: validInput.serviceOrderId,
            result: "FAULT_FOUND",
            createdById: "uuid-user-456",
            createdAt: new Date(),
            completedById: "uuid-user-456",
            completedAt: new Date(),
        } as DiagnosisRecord;

        const mockQuoteRecord = {
            id: "uuid-quote-123",
            serviceOrderId: validInput.serviceOrderId,
            diagnosisId: validInput.diagnosisId,
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: validInput.createdById,
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const setupCreateQuoteMocks = () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(mockDiagnosisRecord);
            vi.mocked(serviceOrderRepository.createQuote).mockResolvedValue(mockQuoteRecord);
        };

        it("should throw if serviceOrderRepository.findDiagnosisById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockRejectedValue(error);

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if diagnosis does not exist", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue(null);

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Diagnosis not found",
                });

            expect(serviceOrderRepository.createQuote).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if diagnosis does not belong to the service order", async () => {
            vi.mocked(serviceOrderRepository.findDiagnosisById).mockResolvedValue({
                ...mockDiagnosisRecord,
                serviceOrderId: "uuid-other-service-order",
            });

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Diagnosis does not belong to this service order",
                });

            expect(serviceOrderRepository.createQuote).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if repository returns null (race condition)", async () => {
            setupCreateQuoteMocks();
            vi.mocked(serviceOrderRepository.createQuote).mockResolvedValue(null);

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer awaiting quote",
                });
        });

        it("should throw CONFLICT if a current quote already exists for the service order", async () => {
            const dbError = new Error("Unique constraint failed");
            setupCreateQuoteMocks();
            vi.mocked(serviceOrderRepository.createQuote).mockRejectedValue(dbError);
            vi.mocked(isUniqueConstraintOn).mockImplementation(
                (_error, field) => field === "service_order_id",
            );

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order already has a current quote",
                });

            expect(isUniqueConstraintOn).toHaveBeenCalledWith(dbError, "service_order_id");
        });

        it("should throw UNAUTHORIZED if created_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCreateQuoteMocks();
            vi.mocked(serviceOrderRepository.createQuote).mockRejectedValue(dbError);
            vi.mocked(isUniqueConstraintOn).mockReturnValue(false);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupCreateQuoteMocks();
            vi.mocked(serviceOrderRepository.createQuote).mockRejectedValue(error);
            vi.mocked(isUniqueConstraintOn).mockReturnValue(false);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should create quote successfully", async () => {
            setupCreateQuoteMocks();

            const result = await serviceOrderService.createQuote(validInput);

            expect(serviceOrderRepository.findDiagnosisById).toHaveBeenCalledWith(validInput.diagnosisId);
            expect(serviceOrderRepository.createQuote).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockQuoteRecord);
        });
    });

    describe("createQuoteItemAndComponents", () => {
        const validInput: CreateQuoteItemAndComponentsInput = {
            quoteId: "uuid-quote-123",
            findingId: "uuid-finding-123",
            description: "Battery replacement",
            createdById: "uuid-user-123",
            components: [
                {
                    type: "PART",
                    description: "Battery",
                    quantity: 1,
                    unitPrice: 80.0,
                },
            ],
        };

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockFindingRecord = {
            id: validInput.findingId,
            diagnosisId: "uuid-diagnosis-123",
            description: "Battery capacity below expected level",
            repairable: true,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedById: null,
            updatedAt: null,
        } as FindingRecord;

        const mockQuoteItemRecord = {
            id: "uuid-quote-item-123",
            quoteId: validInput.quoteId,
            findingId: validInput.findingId,
            description: validInput.description,
            decision: "PENDING",
            createdById: validInput.createdById,
            createdAt: new Date(),
            updatedById: null,
            updatedAt: null,
            quoteItemComponents: [
                {
                    id: "uuid-component-123",
                    quoteItemId: "uuid-quote-item-123",
                    type: "PART",
                    description: "Battery",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(80),
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ],
        } as QuoteItemWithComponents;

        const setupCreateQuoteItemMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(mockFindingRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createQuoteItemAndComponents).mockResolvedValue(mockQuoteItemRecord);

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(serviceOrderRepository.findFindingById).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not DRAFT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "SENT",
            });

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is not in DRAFT status",
                });

            expect(serviceOrderRepository.findFindingById).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.findFindingById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findFindingById).mockRejectedValue(error);

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if finding does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue(null);

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Finding not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if finding does not belong to quote's diagnosis", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue({
                ...mockFindingRecord,
                diagnosisId: "uuid-other-diagnosis",
            });

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Finding does not belong to this quote's diagnosis",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if finding is not repairable", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findFindingById).mockResolvedValue({
                ...mockFindingRecord,
                repairable: false,
            });

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Finding is not repairable",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is no longer DRAFT (race condition)", async () => {
            const { tx } = setupCreateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(false);

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in DRAFT status",
                });

            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.createQuoteItemAndComponents).not.toHaveBeenCalled();
        });

        it("should throw UNAUTHORIZED if created_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCreateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.createQuoteItemAndComponents).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should throw NOT_FOUND if finding_id foreign key is violated (out-of-band delete)", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCreateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.createQuoteItemAndComponents).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "finding_id",
            );

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Finding not found",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "finding_id");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupCreateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.createQuoteItemAndComponents).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should create quote item successfully", async () => {
            const { tx } = setupCreateQuoteItemMocks();

            const result = await serviceOrderService.createQuoteItemAndComponents(validInput);

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(validInput.quoteId);
            expect(serviceOrderRepository.findFindingById).toHaveBeenCalledWith(validInput.findingId);
            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.createQuoteItemAndComponents).toHaveBeenCalledWith(validInput, tx);
            expect(result).toBe(mockQuoteItemRecord);
        });
    });

    describe("getQuoteById", () => {
        const quoteId = "uuid-quote-123";

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.getQuoteById(quoteId))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.getQuoteById(quoteId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });
        });

        it("should return quote", async () => {
            const mockQuoteRecord = {
                id: quoteId,
                serviceOrderId: "uuid-service-order-123",
                diagnosisId: "uuid-diagnosis-123",
                status: "DRAFT",
                submittedAt: null,
                respondedAt: null,
                createdById: "uuid-user-123",
                createdAt: new Date(),
                updatedAt: null,
            } as QuoteRecord;

            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);

            const result = await serviceOrderService.getQuoteById(quoteId);

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(quoteId);
            expect(result).toBe(mockQuoteRecord);
        });
    });

    describe("listQuotesByServiceOrderId", () => {
        const validInput: ListQuotesByServiceOrderIdInput = {
            serviceOrderId: "uuid-service-order-123",
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "AWAITING_QUOTE",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockQuotes = [
            {
                id: "uuid-quote-1",
                serviceOrderId: validInput.serviceOrderId,
                diagnosisId: "uuid-diagnosis-123",
                status: "SUPERSEDED",
                submittedAt: new Date(),
                respondedAt: null,
                createdById: "uuid-user-456",
                createdAt: new Date("2026-10-01T10:00:00Z"),
                updatedAt: null,
            },
            {
                id: "uuid-quote-2",
                serviceOrderId: validInput.serviceOrderId,
                diagnosisId: "uuid-diagnosis-123",
                status: "DRAFT",
                submittedAt: null,
                respondedAt: null,
                createdById: "uuid-user-456",
                createdAt: new Date("2026-10-15T10:00:00Z"),
                updatedAt: null,
            },
        ] as QuoteRecord[];

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.listQuotesByServiceOrderId(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.listQuotesByServiceOrderId(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(serviceOrderRepository.listQuotesByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.listQuotesByServiceOrderId fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listQuotesByServiceOrderId).mockRejectedValue(error);

            await expect(serviceOrderService.listQuotesByServiceOrderId(validInput))
                .rejects.toThrow(error);
        });

        it("should return quotes", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listQuotesByServiceOrderId).mockResolvedValue(mockQuotes);

            const result = await serviceOrderService.listQuotesByServiceOrderId(validInput);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.listQuotesByServiceOrderId).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockQuotes);
        });

        it("should return an empty array when the service order has no quotes", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listQuotesByServiceOrderId).mockResolvedValue([]);

            const result = await serviceOrderService.listQuotesByServiceOrderId(validInput);

            expect(result).toEqual([]);
        });
    });

    describe("getQuoteItemById", () => {
        const quoteItemId = "uuid-quote-item-123";

        const mockQuoteItem = {
            id: quoteItemId,
            quoteId: "uuid-quote-123",
            findingId: "uuid-finding-123",
            description: "Battery replacement",
            decision: "PENDING",
            createdById: "uuid-user-123",
            createdAt: new Date(),
            updatedById: null,
            updatedAt: null,
            quoteItemComponents: [
                {
                    id: "uuid-component-123",
                    quoteItemId,
                    type: "PART",
                    description: "Battery",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(80),
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ],
        } as QuoteItemWithComponents;

        it("should throw if serviceOrderRepository.findQuoteItemById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockRejectedValue(error);

            await expect(serviceOrderService.getQuoteItemById(quoteItemId))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote item does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(null);

            await expect(serviceOrderService.getQuoteItemById(quoteItemId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote item not found",
                });
        });

        it("should return quote item", async () => {
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(mockQuoteItem);

            const result = await serviceOrderService.getQuoteItemById(quoteItemId);

            expect(serviceOrderRepository.findQuoteItemById).toHaveBeenCalledWith(quoteItemId);
            expect(result).toBe(mockQuoteItem);
        });
    });

    describe("listQuoteItemsWithComponentsByQuoteId", () => {
        const validInput: ListQuoteItemsWithComponentsByQuoteIdInput = {
            quoteId: "uuid-quote-123",
        };

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockQuoteItems = [
            {
                id: "uuid-quote-item-1",
                quoteId: validInput.quoteId,
                findingId: "uuid-finding-123",
                description: "Battery replacement",
                decision: "PENDING",
                createdById: "uuid-user-456",
                createdAt: new Date(),
                updatedById: null,
                updatedAt: null,
                quoteItemComponents: [
                    {
                        id: "uuid-component-1",
                        quoteItemId: "uuid-quote-item-1",
                        type: "PART",
                        description: "Battery",
                        quantity: 1,
                        unitPrice: new Prisma.Decimal(80),
                        createdAt: new Date(),
                        updatedAt: null,
                    },
                ],
            },
        ] as QuoteItemWithComponents[];

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.listQuoteItemsWithComponentsByQuoteId(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.listQuoteItemsWithComponentsByQuoteId(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId).mockRejectedValue(error);

            await expect(serviceOrderService.listQuoteItemsWithComponentsByQuoteId(validInput))
                .rejects.toThrow(error);
        });

        it("should return quote items", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId).mockResolvedValue(mockQuoteItems);

            const result = await serviceOrderService.listQuoteItemsWithComponentsByQuoteId(validInput);

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(validInput.quoteId);
            expect(serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockQuoteItems);
        });

        it("should return an empty array when the quote has no items", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.listQuoteItemsWithComponentsByQuoteId).mockResolvedValue([]);

            const result = await serviceOrderService.listQuoteItemsWithComponentsByQuoteId(validInput);

            expect(result).toEqual([]);
        });
    });

    describe("updateQuoteItem", () => {
        const validInput: UpdateQuoteItemAndComponentsInput = {
            quoteItemId: "uuid-quote-item-123",
            description: "Battery replacement (updated)",
            updatedById: "uuid-user-123",
            components: [
                {
                    componentId: "uuid-component-1",
                    type: null,
                    description: null,
                    quantity: 2,
                    unitPrice: null,
                },
            ],
        };

        const mockQuoteItem = {
            id: validInput.quoteItemId,
            quoteId: "uuid-quote-123",
            findingId: "uuid-finding-123",
            description: "Battery replacement",
            decision: "PENDING",
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedById: null,
            updatedAt: null,
            quoteItemComponents: [
                {
                    id: "uuid-component-1",
                    quoteItemId: validInput.quoteItemId,
                    type: "PART",
                    description: "Battery",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(80),
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ],
        } as QuoteItemWithComponents;

        const mockQuoteRecord = {
            id: mockQuoteItem.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockUpdatedQuoteItem = {
            ...mockQuoteItem,
            description: "Battery replacement (updated)",
            updatedById: validInput.updatedById,
            updatedAt: new Date(),
            quoteItemComponents: [
                {
                    ...mockQuoteItem.quoteItemComponents[0],
                    quantity: 2,
                    updatedAt: new Date(),
                },
            ],
        } as QuoteItemWithComponents;

        const setupUpdateQuoteItemMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(mockQuoteItem);
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.updateQuoteItemAndComponents).mockResolvedValue(mockUpdatedQuoteItem);

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteItemById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockRejectedValue(error);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote item does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(null);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote item not found",
                });

            expect(serviceOrderRepository.findQuoteById).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(mockQuoteItem);
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(mockQuoteItem);
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not DRAFT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(mockQuoteItem);
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "SENT",
            });

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is not in DRAFT status",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if lockQuoteIfDraft returns false (race condition)", async () => {
            const { tx } = setupUpdateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(false);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in DRAFT status",
                });

            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(mockQuoteItem.quoteId, tx);
            expect(serviceOrderRepository.updateQuoteItemAndComponents).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.updateQuoteItem fails", async () => {
            const error = new Error("fake error");
            setupUpdateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.updateQuoteItemAndComponents).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isNotFoundError).mockReturnValue(false);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should throw UNAUTHORIZED if updated_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupUpdateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.updateQuoteItemAndComponents).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "updated_by",
            );

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "updated_by");
        });

        it("should throw NOT_FOUND if a component was deleted mid-flight (P2025)", async () => {
            const dbError = new Error("Record to update not found");
            setupUpdateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.updateQuoteItemAndComponents).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isNotFoundError).mockReturnValue(true);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote item or component not found",
                });

            expect(isNotFoundError).toHaveBeenCalledWith(dbError);
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupUpdateQuoteItemMocks();
            vi.mocked(serviceOrderRepository.updateQuoteItemAndComponents).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isNotFoundError).mockReturnValue(false);

            await expect(serviceOrderService.updateQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should update quote item successfully", async () => {
            const { tx } = setupUpdateQuoteItemMocks();

            const result = await serviceOrderService.updateQuoteItemAndComponents(validInput);

            expect(serviceOrderRepository.findQuoteItemById).toHaveBeenCalledWith(validInput.quoteItemId);
            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(mockQuoteItem.quoteId);
            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(mockQuoteItem.quoteId, tx);
            expect(serviceOrderRepository.updateQuoteItemAndComponents).toHaveBeenCalledWith(validInput, tx);
            expect(result).toBe(mockUpdatedQuoteItem);
        });
    });

    describe("deleteQuoteItem", () => {
        const quoteItemId = "uuid-quote-item-123";

        const mockQuoteItem = {
            id: quoteItemId,
            quoteId: "uuid-quote-123",
            findingId: "uuid-finding-123",
            description: "Battery replacement",
            decision: "PENDING",
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedById: null,
            updatedAt: null,
            quoteItemComponents: [
                {
                    id: "uuid-component-1",
                    quoteItemId,
                    type: "PART",
                    description: "Battery",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(80),
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ],
        } as QuoteItemWithComponents;

        const setupDeleteQuoteItemMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(mockQuoteItem);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.deleteQuoteItemById).mockResolvedValue(true);

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteItemById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockRejectedValue(error);

            await expect(serviceOrderService.deleteQuoteItem(quoteItemId))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote item does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteItemById).mockResolvedValue(null);

            await expect(serviceOrderService.deleteQuoteItem(quoteItemId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote item not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if lockQuoteIfDraft returns false (race condition)", async () => {
            const { tx } = setupDeleteQuoteItemMocks();
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(false);

            await expect(serviceOrderService.deleteQuoteItem(quoteItemId))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in DRAFT status",
                });

            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(mockQuoteItem.quoteId, tx);
            expect(serviceOrderRepository.deleteQuoteItemById).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if deleteQuoteItemById returns false (item deleted mid-flight)", async () => {
            const { tx } = setupDeleteQuoteItemMocks();
            vi.mocked(serviceOrderRepository.deleteQuoteItemById).mockResolvedValue(false);

            await expect(serviceOrderService.deleteQuoteItem(quoteItemId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote item not found",
                });

            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(mockQuoteItem.quoteId, tx);
            expect(serviceOrderRepository.deleteQuoteItemById).toHaveBeenCalledWith(quoteItemId, tx);
        });

        it("should delete quote item successfully", async () => {
            const { tx } = setupDeleteQuoteItemMocks();

            await expect(serviceOrderService.deleteQuoteItem(quoteItemId))
                .resolves.toBeUndefined();

            expect(serviceOrderRepository.findQuoteItemById).toHaveBeenCalledWith(quoteItemId);
            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(mockQuoteItem.quoteId, tx);
            expect(serviceOrderRepository.deleteQuoteItemById).toHaveBeenCalledWith(quoteItemId, tx);
        });
    });

    describe("requestQuoteSubmission", () => {
        const validInput: RequestQuoteSubmissionInput = {
            quoteId: "uuid-quote-123",
            submissionRequestedBy: "uuid-user-123",
        };

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            status: "DRAFT",
            submissionRequestedById: null,
            submittedAt: null,
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.requestQuoteSubmission(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.requestQuoteSubmission(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(serviceOrderRepository.requestQuoteSubmission).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not DRAFT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "SENT",
                submittedAt: new Date(),
            });

            await expect(serviceOrderService.requestQuoteSubmission(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is not in DRAFT status",
                });

            expect(serviceOrderRepository.requestQuoteSubmission).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.requestQuoteSubmission fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.requestQuoteSubmission).mockRejectedValue(error);

            await expect(serviceOrderService.requestQuoteSubmission(validInput))
                .rejects.toThrow(error);
        });

        it("should throw CONFLICT if requestQuoteSubmission returns false (race condition)", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.requestQuoteSubmission).mockResolvedValue(false);

            await expect(serviceOrderService.requestQuoteSubmission(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in DRAFT status",
                });
        });

        it("should request quote submission successfully", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.requestQuoteSubmission).mockResolvedValue(true);

            await expect(serviceOrderService.requestQuoteSubmission(validInput))
                .resolves.toBeUndefined();

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(validInput.quoteId);
            expect(serviceOrderRepository.requestQuoteSubmission).toHaveBeenCalledWith(validInput);
        });
    });

    describe("reviseQuote", () => {
        const validInput: ReviseQuoteInput = {
            quoteId: "uuid-quote-123",
            revisedById: "uuid-user-123",
        };

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            status: "SENT",
            submittedAt: new Date(),
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockServiceOrderRecord = {
            id: mockQuoteRecord.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "AWAITING_APPROVAL",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockNewQuoteRecord = {
            ...mockQuoteRecord,
            id: "uuid-new-quote-123",
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: validInput.revisedById,
            updatedAt: null,
        } as QuoteRecord;

        const setupReviseQuoteMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.supersedeQuote).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.cloneQuote).mockResolvedValue(mockNewQuoteRecord);
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue("AWAITING_APPROVAL");
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: "AWAITING_APPROVAL",
                toStatus: "AWAITING_QUOTE",
                changeSource: "USER",
                changedById: validInput.revisedById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(serviceOrderRepository.findById).not.toHaveBeenCalled();
            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not SUBMISSION_PENDING or SENT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "DRAFT",
            });

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is not in a valid status for revision",
                });

            expect(serviceOrderRepository.findById).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if service order is not AWAITING_QUOTE or AWAITING_APPROVAL", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "WAITING_DIAGNOSIS",
            });

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is not in a valid status for quote revision",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if supersedeQuote returns false (race condition)", async () => {
            const { tx } = setupReviseQuoteMocks();
            vi.mocked(serviceOrderRepository.supersedeQuote).mockResolvedValue(false);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in a valid status for revision",
                });

            expect(serviceOrderRepository.supersedeQuote).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.cloneQuote).not.toHaveBeenCalled();
        });

        it("should propagate error when supersedeQuote throws", async () => {
            const { tx } = setupReviseQuoteMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.supersedeQuote).mockRejectedValue(error);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.supersedeQuote).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.cloneQuote).not.toHaveBeenCalled();
        });

        it("should propagate error when cloneQuote fails", async () => {
            const { tx } = setupReviseQuoteMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.cloneQuote).mockRejectedValue(error);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.cloneQuote).toHaveBeenCalledWith(
                validInput.quoteId,
                validInput.revisedById,
                tx,
            );
        });

        it("should throw CONFLICT if service order is no longer available under lock", async () => {
            const { tx } = setupReviseQuoteMocks();
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue(null);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer available for quote revision",
                });

            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_QUOTE", "AWAITING_APPROVAL"],
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should propagate error when lockServiceOrderIfInStatuses throws", async () => {
            const { tx } = setupReviseQuoteMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockRejectedValue(error);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_QUOTE", "AWAITING_APPROVAL"],
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should return the new quote without updating the service order when lock returns AWAITING_QUOTE", async () => {
            const { tx } = setupReviseQuoteMocks();
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue("AWAITING_QUOTE");

            const result = await serviceOrderService.reviseQuote(validInput);

            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_QUOTE", "AWAITING_APPROVAL"],
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
            expect(result).toBe(mockNewQuoteRecord);
        });

        it("should short-circuit without touching the SO when quote is SUBMISSION_PENDING and SO is AWAITING_QUOTE", async () => {
            const { tx } = setupReviseQuoteMocks();
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "SUBMISSION_PENDING",
                submittedAt: null,
            });
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "AWAITING_QUOTE",
            });
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue("AWAITING_QUOTE");

            const result = await serviceOrderService.reviseQuote(validInput);

            expect(serviceOrderRepository.supersedeQuote).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.cloneQuote).toHaveBeenCalledWith(
                validInput.quoteId,
                validInput.revisedById,
                tx,
            );
            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_QUOTE", "AWAITING_APPROVAL"],
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
            expect(result).toBe(mockNewQuoteRecord);
        });

        it("should throw CONFLICT if updateServiceOrderStatus returns false (race condition)", async () => {
            const { tx } = setupReviseQuoteMocks();
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(false);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer available for quote revision",
                });

            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    expectedStatuses: ["AWAITING_APPROVAL"],
                    toStatus: "AWAITING_QUOTE",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should propagate error when createServiceOrderStatusHistory fails", async () => {
            const { tx } = setupReviseQuoteMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.reviseQuote(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: "AWAITING_APPROVAL",
                    toStatus: "AWAITING_QUOTE",
                    changeSource: "USER",
                    changedById: validInput.revisedById,
                },
                tx,
            );
        });

        it("should supersede, clone, lock, transition to AWAITING_QUOTE and record history", async () => {
            const { tx } = setupReviseQuoteMocks();

            const result = await serviceOrderService.reviseQuote(validInput);

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(validInput.quoteId);
            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(mockQuoteRecord.serviceOrderId);
            expect(serviceOrderRepository.supersedeQuote).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.cloneQuote).toHaveBeenCalledWith(
                validInput.quoteId,
                validInput.revisedById,
                tx,
            );
            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_QUOTE", "AWAITING_APPROVAL"],
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    expectedStatuses: ["AWAITING_APPROVAL"],
                    toStatus: "AWAITING_QUOTE",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: "AWAITING_APPROVAL",
                    toStatus: "AWAITING_QUOTE",
                    changeSource: "USER",
                    changedById: validInput.revisedById,
                },
                tx,
            );
            expect(result).toBe(mockNewQuoteRecord);
        });
    });

    describe("quoteDecision", () => {
        const validInput: QuoteDecisionInput = {
            quoteId: "uuid-quote-123",
            decisionRegisteredById: "uuid-user-123",
            itemDecisions: [
                { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                { quoteItemId: "uuid-item-2", decision: "APPROVED" },
            ],
        };

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: "uuid-diagnosis-123",
            status: "SENT",
            submittedAt: new Date(),
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockServiceOrderRecord = {
            id: mockQuoteRecord.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "AWAITING_APPROVAL",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockQuoteItems = [
            { id: "uuid-item-1" },
            { id: "uuid-item-2" },
        ] as QuoteItemRecord[];

        const setupQuoteDecisionMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listQuoteItemsByQuoteId).mockResolvedValue(mockQuoteItems);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.markQuoteDecided).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.applyQuoteItemDecisions).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: "AWAITING_APPROVAL",
                toStatus: "AWAITING_MAINTENANCE",
                changeSource: "USER",
                changedById: validInput.decisionRegisteredById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.findById).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(serviceOrderRepository.findById).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not SENT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "DRAFT",
            });

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is not in a valid status for decision",
                });

            expect(serviceOrderRepository.findById).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.listQuoteItemsByQuoteId).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(serviceOrderRepository.listQuoteItemsByQuoteId).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if service order is not AWAITING_APPROVAL", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "AWAITING_QUOTE",
            });

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is not in a valid status for quote decision",
                });

            expect(serviceOrderRepository.listQuoteItemsByQuoteId).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT when the payload contains duplicate quote item ids", async () => {
            setupQuoteDecisionMocks();

            const duplicateInput: QuoteDecisionInput = {
                ...validInput,
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                ],
            };

            await expect(serviceOrderService.quoteDecision(duplicateInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload contains duplicate quote item ids",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.missingIds when items are omitted", async () => {
            setupQuoteDecisionMocks();

            const missingInput: QuoteDecisionInput = {
                ...validInput,
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                ],
            };

            await expect(serviceOrderService.quoteDecision(missingInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload must include a decision for every quote item and no unknown ids",
                    details: {
                        missingIds: ["uuid-item-2"],
                        unknownIds: [],
                    },
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.unknownIds when unknown items are included", async () => {
            setupQuoteDecisionMocks();

            const unknownInput: QuoteDecisionInput = {
                ...validInput,
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                    { quoteItemId: "uuid-item-2", decision: "APPROVED" },
                    { quoteItemId: "uuid-item-foreign", decision: "APPROVED" },
                ],
            };

            await expect(serviceOrderService.quoteDecision(unknownInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload must include a decision for every quote item and no unknown ids",
                    details: {
                        missingIds: [],
                        unknownIds: ["uuid-item-foreign"],
                    },
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if markQuoteDecided returns false (race condition)", async () => {
            const { tx } = setupQuoteDecisionMocks();
            vi.mocked(serviceOrderRepository.markQuoteDecided).mockResolvedValue(false);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in a valid status for decision",
                });

            expect(serviceOrderRepository.markQuoteDecided).toHaveBeenCalledWith(mockQuoteRecord.id, tx);
            expect(serviceOrderRepository.applyQuoteItemDecisions).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if applyQuoteItemDecisions returns false (race condition)", async () => {
            const { tx } = setupQuoteDecisionMocks();
            vi.mocked(serviceOrderRepository.applyQuoteItemDecisions).mockResolvedValue(false);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote item state changed during decision",
                });

            expect(serviceOrderRepository.applyQuoteItemDecisions).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if updateServiceOrderStatus returns false (race condition)", async () => {
            setupQuoteDecisionMocks();
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(false);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer in a valid status for quote decision",
                });

            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should propagate error when createServiceOrderStatusHistory fails", async () => {
            setupQuoteDecisionMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toThrow(error);
        });

        it("should throw UNAUTHORIZED if changed_by foreign key is violated", async () => {
            setupQuoteDecisionMocks();
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "changed_by",
            );

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "changed_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            setupQuoteDecisionMocks();
            const error = new Error("fake error");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw error; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.quoteDecision(validInput))
                .rejects.toThrow(error);
        });

        it("should mark the quote decided, apply decisions, and move the SO to AWAITING_MAINTENANCE when at least one item is approved", async () => {
            const { tx } = setupQuoteDecisionMocks();

            const result = await serviceOrderService.quoteDecision(validInput);

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(validInput.quoteId);
            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(mockQuoteRecord.serviceOrderId);
            expect(serviceOrderRepository.listQuoteItemsByQuoteId).toHaveBeenCalledWith({
                quoteId: mockQuoteRecord.id,
            });
            expect(serviceOrderRepository.markQuoteDecided).toHaveBeenCalledWith(mockQuoteRecord.id, tx);
            expect(serviceOrderRepository.applyQuoteItemDecisions).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    expectedStatuses: ["AWAITING_APPROVAL"],
                    toStatus: "AWAITING_MAINTENANCE",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: "AWAITING_APPROVAL",
                    toStatus: "AWAITING_MAINTENANCE",
                    changeSource: "USER",
                    changedById: validInput.decisionRegisteredById,
                },
                tx,
            );
            expect(result).toBeUndefined();
        });

        it("should move the SO to AWAITING_DELIVERY when no item is approved", async () => {
            const { tx } = setupQuoteDecisionMocks();

            const rejectedInput: QuoteDecisionInput = {
                ...validInput,
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "DECLINED" },
                    { quoteItemId: "uuid-item-2", decision: "DECLINED" },
                ],
            };

            await serviceOrderService.quoteDecision(rejectedInput);

            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    expectedStatuses: ["AWAITING_APPROVAL"],
                    toStatus: "AWAITING_DELIVERY",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: "AWAITING_APPROVAL",
                    toStatus: "AWAITING_DELIVERY",
                    changeSource: "USER",
                    changedById: validInput.decisionRegisteredById,
                },
                tx,
            );
        });
    });

    describe("createPreApprovedServiceOrder", () => {
        const validInput: CreatePreApprovedServiceOrderInput = {
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            createdById: "uuid-user-123",
        };

        const mockServiceOrderRecord = {
            id: "uuid-service-order-123",
            customerId: "uuid-customer-123",
            deviceId: validInput.deviceId,
            reportedProblem: validInput.reportedProblem,
            status: "AWAITING_QUOTE",
            createdById: validInput.createdById,
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockQuoteRecord = {
            id: "uuid-quote-123",
            serviceOrderId: mockServiceOrderRecord.id,
            diagnosisId: null,
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: validInput.createdById,
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const setupCreatePreApprovedMocks = () => {
            const tx = {} as any;

            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.createPreApproved).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: null,
                toStatus: "AWAITING_QUOTE",
                changeSource: "USER",
                changedById: validInput.createdById,
                createdAt: new Date(),
            });
            vi.mocked(serviceOrderRepository.createPreApprovedQuote).mockResolvedValue(mockQuoteRecord);

            return { tx };
        };

        it("should throw if serviceOrderRepository.createPreApproved fails", async () => {
            const error = new Error("fake error");
            const { tx } = setupCreatePreApprovedMocks();
            vi.mocked(serviceOrderRepository.createPreApproved).mockRejectedValue(error);

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.createPreApproved).toHaveBeenCalledWith(
                {
                    deviceId: validInput.deviceId,
                    reportedProblem: validInput.reportedProblem,
                    createdById: validInput.createdById,
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createPreApprovedQuote).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if device does not exist", async () => {
            setupCreatePreApprovedMocks();
            vi.mocked(serviceOrderRepository.createPreApproved).mockResolvedValue(null);

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Device not found",
                });

            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createPreApprovedQuote).not.toHaveBeenCalled();
        });

        it("should propagate error when creating the status history fails", async () => {
            const { tx } = setupCreatePreApprovedMocks();
            const error = new Error("History creation failed");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: null,
                    toStatus: "AWAITING_QUOTE",
                    changeSource: "USER",
                    changedById: validInput.createdById,
                },
                tx,
            );
            expect(serviceOrderRepository.createPreApprovedQuote).not.toHaveBeenCalled();
        });

        it("should throw INTERNAL if the pre-approved quote could not be created", async () => {
            setupCreatePreApprovedMocks();
            vi.mocked(serviceOrderRepository.createPreApprovedQuote).mockResolvedValue(null);

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 500,
                    message: "Pre-approved quote could not be created",
                });
        });

        it("should throw UNAUTHORIZED if created_by foreign key constraint is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    code: "USER_NOT_FOUND",
                    message: "Authenticated user no longer exists",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should throw CONFLICT if the device already has an active service order", async () => {
            const dbError = new Error("Unique constraint failed");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockImplementation(
                (_error, field) => field === "device_id",
            );

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "This device already has an active service order",
                });

            expect(isUniqueConstraintOn).toHaveBeenCalledWith(dbError, "device_id");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw error; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createPreApprovedServiceOrder(validInput))
                .rejects.toThrow(error);
        });

        it("should create the service order and pre-approved quote in a transaction", async () => {
            const { tx } = setupCreatePreApprovedMocks();

            const result = await serviceOrderService.createPreApprovedServiceOrder(validInput);

            expect(serviceOrderRepository.createPreApproved).toHaveBeenCalledWith(
                {
                    deviceId: validInput.deviceId,
                    reportedProblem: validInput.reportedProblem,
                    createdById: validInput.createdById,
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: null,
                    toStatus: "AWAITING_QUOTE",
                    changeSource: "USER",
                    changedById: validInput.createdById,
                },
                tx,
            );
            expect(serviceOrderRepository.createPreApprovedQuote).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    createdById: validInput.createdById,
                },
                tx,
            );
            expect(result).toEqual({
                serviceOrder: mockServiceOrderRecord,
                quote: mockQuoteRecord,
            });
        });
    });

    describe("createPreApprovedQuoteItemAndComponents", () => {
        const validInput: CreatePreApprovedQuoteItemAndComponentsInput = {
            quoteId: "uuid-quote-123",
            description: "Battery replacement",
            createdById: "uuid-user-123",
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

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: null,
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockQuoteItemRecord = {
            id: "uuid-quote-item-123",
            quoteId: validInput.quoteId,
            findingId: null,
            description: validInput.description,
            decision: "APPROVED",
            createdById: validInput.createdById,
            createdAt: new Date(),
            updatedById: null,
            updatedAt: null,
            quoteItemComponents: [
                {
                    id: "uuid-component-1",
                    quoteItemId: "uuid-quote-item-123",
                    type: "PART",
                    description: "Battery",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(80),
                    createdAt: new Date(),
                    updatedAt: null,
                },
                {
                    id: "uuid-component-2",
                    quoteItemId: "uuid-quote-item-123",
                    type: "LABOR",
                    description: "Battery replacement labor",
                    quantity: 1,
                    unitPrice: new Prisma.Decimal(20),
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ],
        } as QuoteItemWithComponents;

        const setupCreatePreApprovedItemMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createPreApprovedQuoteItemAndComponents).mockResolvedValue(mockQuoteItemRecord);

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Quote not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not DRAFT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "SENT",
            });

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is not in DRAFT status",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if the quote has a diagnosis (not a pre-approved flow)", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                diagnosisId: "uuid-diagnosis-123",
            });

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Pre-approved quote should not have a diagnosis",
                });

            expect(getPrisma).not.toHaveBeenCalled();
            expect(serviceOrderRepository.lockQuoteIfDraft).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createPreApprovedQuoteItemAndComponents).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if lockQuoteIfDraft returns false (race condition)", async () => {
            const { tx } = setupCreatePreApprovedItemMocks();
            vi.mocked(serviceOrderRepository.lockQuoteIfDraft).mockResolvedValue(false);

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Quote is no longer in DRAFT status",
                });

            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.createPreApprovedQuoteItemAndComponents).not.toHaveBeenCalled();
        });

        it("should throw UNAUTHORIZED if created_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCreatePreApprovedItemMocks();
            vi.mocked(serviceOrderRepository.createPreApprovedQuoteItemAndComponents).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "created_by",
            );

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    message: "Authenticated user no longer exists",
                    code: "USER_NOT_FOUND",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "created_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupCreatePreApprovedItemMocks();
            vi.mocked(serviceOrderRepository.createPreApprovedQuoteItemAndComponents).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput))
                .rejects.toThrow(error);
        });

        it("should create the pre-approved quote item within a transaction", async () => {
            const { tx } = setupCreatePreApprovedItemMocks();

            const result = await serviceOrderService.createPreApprovedQuoteItemAndComponents(validInput);

            expect(serviceOrderRepository.findQuoteById).toHaveBeenCalledWith(validInput.quoteId);
            expect(serviceOrderRepository.lockQuoteIfDraft).toHaveBeenCalledWith(validInput.quoteId, tx);
            expect(serviceOrderRepository.createPreApprovedQuoteItemAndComponents).toHaveBeenCalledWith(validInput, tx);
            expect(result).toBe(mockQuoteItemRecord);
        });
    });

    describe("finalizePreApprovedQuote", () => {
        const validInput: FinalizePreApprovedQuoteInput = {
            quoteId: "uuid-quote-123",
            finalizedById: "uuid-user-123",
        };

        const mockQuoteRecord = {
            id: validInput.quoteId,
            serviceOrderId: "uuid-service-order-123",
            diagnosisId: null,
            status: "DRAFT",
            submittedAt: null,
            respondedAt: null,
            createdById: "uuid-user-456",
            createdAt: new Date(),
            updatedAt: null,
        } as QuoteRecord;

        const mockServiceOrderRecord = {
            id: mockQuoteRecord.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked.",
            status: "AWAITING_QUOTE",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockApprovedItems = [
            { id: "uuid-item-1", decision: "APPROVED" },
            { id: "uuid-item-2", decision: "APPROVED" },
        ] as QuoteItemRecord[];

        const setupFinalizeMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listQuoteItemsByQuoteId).mockResolvedValue(mockApprovedItems);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.finalizePreApprovedQuote).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: "AWAITING_QUOTE",
                toStatus: "AWAITING_MAINTENANCE",
                changeSource: "USER",
                changedById: validInput.finalizedById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findQuoteById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockRejectedValue(error);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toThrow(error);

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if quote does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(null);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 404, message: "Quote not found" });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote is not DRAFT", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                status: "SENT",
            });

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "Quote is not in DRAFT status" });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if quote has a diagnosis (standard flow)", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue({
                ...mockQuoteRecord,
                diagnosisId: "uuid-diagnosis-123",
            });

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "Pre-approved quote should not have a diagnosis" });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 404, message: "Service order not found" });
        });

        it("should throw CONFLICT if service order is not AWAITING_QUOTE", async () => {
            vi.mocked(serviceOrderRepository.findQuoteById).mockResolvedValue(mockQuoteRecord);
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "WAITING_DIAGNOSIS",
            });

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "Service order is not in AWAITING_QUOTE status" });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if the quote has no items", async () => {
            setupFinalizeMocks();
            vi.mocked(serviceOrderRepository.listQuoteItemsByQuoteId).mockResolvedValue([]);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "Quote must have at least one item to be finalized" });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if any quote item is not APPROVED", async () => {
            setupFinalizeMocks();
            vi.mocked(serviceOrderRepository.listQuoteItemsByQuoteId).mockResolvedValue([
                { id: "uuid-item-1", decision: "APPROVED" },
                { id: "uuid-item-2", decision: "PENDING" },
            ] as QuoteItemRecord[]);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "All quote items must be approved to finalize" });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if finalizePreApprovedQuote returns false (race)", async () => {
            const { tx } = setupFinalizeMocks();
            vi.mocked(serviceOrderRepository.finalizePreApprovedQuote).mockResolvedValue(false);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "Quote is no longer in a valid status for finalization" });

            expect(serviceOrderRepository.finalizePreApprovedQuote).toHaveBeenCalledWith(mockQuoteRecord.id, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if updateServiceOrderStatus returns false (race)", async () => {
            setupFinalizeMocks();
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(false);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 409, message: "Service order is no longer in a valid status for finalization" });

            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should propagate error when createServiceOrderStatusHistory fails", async () => {
            setupFinalizeMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should throw UNAUTHORIZED if changed_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupFinalizeMocks();
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw dbError; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "changed_by",
            );

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toMatchObject({ statusCode: 401, code: "USER_NOT_FOUND", message: "Authenticated user no longer exists" });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "changed_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupFinalizeMocks();
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async () => { throw error; }),
            } as any);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.finalizePreApprovedQuote(validInput))
                .rejects.toThrow(error);
        });

        it("should finalize the quote and move the service order to AWAITING_MAINTENANCE", async () => {
            const { tx } = setupFinalizeMocks();

            await serviceOrderService.finalizePreApprovedQuote(validInput);

            expect(serviceOrderRepository.finalizePreApprovedQuote).toHaveBeenCalledWith(mockQuoteRecord.id, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    expectedStatuses: ["AWAITING_QUOTE"],
                    toStatus: "AWAITING_MAINTENANCE",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: "AWAITING_QUOTE",
                    toStatus: "AWAITING_MAINTENANCE",
                    changeSource: "USER",
                    changedById: validInput.finalizedById,
                },
                tx,
            );
        });
    });

    describe("createServiceExecutionWithItems", () => {
        const validInput: CreateServiceExecutionWithItemsInput = {
            serviceOrderId: "uuid-service-order-123",
            performedById: "uuid-user-123",
            quoteItemIds: ["uuid-item-1", "uuid-item-2"],
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "AWAITING_MAINTENANCE",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockDecidedQuoteItems = [
            { id: "uuid-item-1", decision: "APPROVED" },
            { id: "uuid-item-2", decision: "APPROVED" },
        ] as QuoteItemRecord[];

        const mockExecution = {
            id: "uuid-execution-123",
            serviceOrderId: validInput.serviceOrderId,
            performedById: validInput.performedById,
            startedAt: new Date(),
            completedAt: null,
            executedItems: [
                {
                    id: "uuid-executed-1",
                    serviceExecutionId: "uuid-execution-123",
                    quoteItemId: "uuid-item-1",
                    createdAt: new Date(),
                    completedAt: null
                },
                {
                    id: "uuid-executed-2",
                    serviceExecutionId: "uuid-execution-123",
                    quoteItemId: "uuid-item-2",
                    createdAt: new Date(),
                    completedAt: null
                },
            ],
        } as ServiceExecutionWithItems;

        const setupCreateExecutionMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).mockResolvedValue(mockDecidedQuoteItems);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue("AWAITING_MAINTENANCE");
            vi.mocked(serviceOrderRepository.createServiceExecutionWithItems).mockResolvedValue(mockExecution);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: "AWAITING_MAINTENANCE",
                toStatus: "IN_MAINTENANCE",
                changeSource: "USER",
                changedById: validInput.performedById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if service order is not in a valid status", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "AWAITING_QUOTE",
            });

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is not in a valid status for execution",
                });

            expect(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.duplicateIds when the payload contains duplicate ids", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);

            const duplicateInput: CreateServiceExecutionWithItemsInput = {
                ...validInput,
                quoteItemIds: ["uuid-item-1", "uuid-item-1"],
            };

            await expect(serviceOrderService.createServiceExecutionWithItems(duplicateInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload contains duplicate quote item ids",
                    details: { duplicateIds: ["uuid-item-1"] },
                });

            expect(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if there are no decided quote items for the service order", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).mockResolvedValue([]);

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "No approved quote items available for execution",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.unknownIds when the payload contains unknown ids", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).mockResolvedValue(mockDecidedQuoteItems);

            const unknownInput: CreateServiceExecutionWithItemsInput = {
                ...validInput,
                quoteItemIds: ["uuid-item-1", "uuid-item-foreign"],
            };

            await expect(serviceOrderService.createServiceExecutionWithItems(unknownInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload contains quote item ids that do not belong to the decided quote",
                    details: { unknownIds: ["uuid-item-foreign"] },
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if any matching quote item is not APPROVED", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).mockResolvedValue([
                { id: "uuid-item-1", decision: "APPROVED" },
                { id: "uuid-item-2", decision: "DECLINED" },
            ] as QuoteItemRecord[]);

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "All quote items must be approved to be executed",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if lockServiceOrderIfInStatuses returns null (race condition)", async () => {
            const { tx } = setupCreateExecutionMocks();
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue(null);

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer in a valid status for execution",
                });

            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_MAINTENANCE", "IN_MAINTENANCE"],
                tx,
            );
            expect(serviceOrderRepository.createServiceExecutionWithItems).not.toHaveBeenCalled();
        });

        it("should throw UNAUTHORIZED if performed_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCreateExecutionMocks();
            vi.mocked(serviceOrderRepository.createServiceExecutionWithItems).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "performed_by",
            );

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    code: "USER_NOT_FOUND",
                    message: "Authenticated user no longer exists",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "performed_by");
        });

        it("should throw CONFLICT if a quote item is already part of another execution (unique violation)", async () => {
            const dbError = new Error("Unique constraint failed");
            setupCreateExecutionMocks();
            vi.mocked(serviceOrderRepository.createServiceExecutionWithItems).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockImplementation(
                (_error, field) => field === "quote_item_id",
            );

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Some quote items are already part of another execution",
                });

            expect(isUniqueConstraintOn).toHaveBeenCalledWith(dbError, "quote_item_id");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupCreateExecutionMocks();
            vi.mocked(serviceOrderRepository.createServiceExecutionWithItems).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);
            vi.mocked(isUniqueConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.createServiceExecutionWithItems(validInput))
                .rejects.toThrow(error);
        });

        it("should create the execution and transition the SO to IN_MAINTENANCE when starting from AWAITING_MAINTENANCE", async () => {
            const { tx } = setupCreateExecutionMocks();

            const result = await serviceOrderService.createServiceExecutionWithItems(validInput);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.listDecidedQuoteItemsByServiceOrderId).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_MAINTENANCE", "IN_MAINTENANCE"],
                tx,
            );
            expect(serviceOrderRepository.createServiceExecutionWithItems).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    expectedStatuses: ["AWAITING_MAINTENANCE"],
                    toStatus: "IN_MAINTENANCE",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: mockServiceOrderRecord.id,
                    fromStatus: "AWAITING_MAINTENANCE",
                    toStatus: "IN_MAINTENANCE",
                    changeSource: "USER",
                    changedById: validInput.performedById,
                },
                tx,
            );
            expect(result).toBe(mockExecution);
        });

        it("should create the execution without transitioning when the SO is already IN_MAINTENANCE", async () => {
            const { tx } = setupCreateExecutionMocks();
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "IN_MAINTENANCE",
            });
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue("IN_MAINTENANCE");

            const result = await serviceOrderService.createServiceExecutionWithItems(validInput);

            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                mockServiceOrderRecord.id,
                ["AWAITING_MAINTENANCE", "IN_MAINTENANCE"],
                tx,
            );
            expect(serviceOrderRepository.createServiceExecutionWithItems).toHaveBeenCalledWith(validInput, tx);
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
            expect(result).toBe(mockExecution);
        });
    });

    describe("completeServiceExecutionItems", () => {
        const validInput: CompleteServiceExecutionItemsInput = {
            serviceExecutionId: "uuid-execution-123",
            executedItemIds: ["uuid-executed-1", "uuid-executed-2"],
            performedBy: { id: "uuid-user-123", role: "TECHNICIAN" },
        };

        const mockExecution = {
            id: validInput.serviceExecutionId,
            serviceOrderId: "uuid-service-order-123",
            performedById: "uuid-user-123",
            startedAt: new Date(),
            completedAt: null,
            executedItems: [
                { id: "uuid-executed-1", serviceExecutionId: validInput.serviceExecutionId, quoteItemId: "uuid-item-1", createdAt: new Date(), completedAt: null },
                { id: "uuid-executed-2", serviceExecutionId: validInput.serviceExecutionId, quoteItemId: "uuid-item-2", createdAt: new Date(), completedAt: null },
            ],
        } as ServiceExecutionWithItems;

        const setupCompleteExecutionMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(mockExecution);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue("IN_MAINTENANCE");
            vi.mocked(serviceOrderRepository.completeExecutedItems).mockResolvedValue(2);
            vi.mocked(serviceOrderRepository.completeServiceExecutionIfAllItemsDone).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).mockResolvedValue(false);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: "uuid-service-order-123",
                fromStatus: "IN_MAINTENANCE",
                toStatus: "AWAITING_DELIVERY",
                changeSource: "USER",
                changedById: validInput.performedBy.id,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findServiceExecutionWithItemsById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockRejectedValue(error);

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toThrow(error);

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service execution does not exist", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(null);

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service execution not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.duplicateIds when the payload contains duplicate ids", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(mockExecution);

            const duplicateInput: CompleteServiceExecutionItemsInput = {
                ...validInput,
                executedItemIds: ["uuid-executed-1", "uuid-executed-1"],
            };

            await expect(serviceOrderService.completeServiceExecutionItems(duplicateInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload contains duplicate executed item ids",
                    details: { duplicateIds: ["uuid-executed-1"] },
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw FORBIDDEN if performedBy is neither the execution owner nor an ADMIN", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(mockExecution);

            const unauthorizedInput: CompleteServiceExecutionItemsInput = {
                ...validInput,
                performedBy: { id: "uuid-user-other", role: "TECHNICIAN" },
            };

            await expect(serviceOrderService.completeServiceExecutionItems(unauthorizedInput))
                .rejects.toMatchObject({
                    statusCode: 403,
                    message: "Only the technician who started this execution or an ADMIN can complete its items",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.unknownIds when the payload contains ids from another execution", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(mockExecution);

            const unknownInput: CompleteServiceExecutionItemsInput = {
                ...validInput,
                executedItemIds: ["uuid-executed-1", "uuid-executed-foreign"],
            };

            await expect(serviceOrderService.completeServiceExecutionItems(unknownInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Payload contains executed item ids that do not belong to this execution",
                    details: { unknownIds: ["uuid-executed-foreign"] },
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT with details.alreadyCompletedIds when an item is already completed", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue({
                ...mockExecution,
                executedItems: [
                    { ...mockExecution.executedItems[0]!, completedAt: new Date() },
                    mockExecution.executedItems[1]!,
                ],
            });

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Some executed items are already completed",
                    details: { alreadyCompletedIds: ["uuid-executed-1"] },
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if lockServiceOrderIfInStatuses returns null (race condition)", async () => {
            const { tx } = setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.lockServiceOrderIfInStatuses).mockResolvedValue(null);

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer in IN_MAINTENANCE",
                });

            expect(serviceOrderRepository.lockServiceOrderIfInStatuses).toHaveBeenCalledWith(
                "uuid-service-order-123",
                ["IN_MAINTENANCE"],
                tx,
            );
            expect(serviceOrderRepository.completeExecutedItems).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if completeExecutedItems updated fewer rows than requested (race condition)", async () => {
            const { tx } = setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.completeExecutedItems).mockResolvedValue(1);

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Some executed items were already completed concurrently",
                });

            expect(serviceOrderRepository.completeExecutedItems).toHaveBeenCalledWith(validInput.executedItemIds, tx);
            expect(serviceOrderRepository.completeServiceExecutionIfAllItemsDone).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if updateServiceOrderStatus returns false (defensive)", async () => {
            setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.updateServiceOrderStatus).mockResolvedValue(false);

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer in IN_MAINTENANCE",
                });

            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should throw UNAUTHORIZED if changed_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(dbError);
            vi.mocked(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).mockResolvedValue(true);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "changed_by",
            );

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    code: "USER_NOT_FOUND",
                    message: "Authenticated user no longer exists",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "changed_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.completeExecutedItems).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.completeServiceExecutionItems(validInput))
                .rejects.toThrow(error);
        });

        it("should complete items without transitioning the SO when not all approved items are executed", async () => {
            const { tx } = setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).mockResolvedValue(false);

            await serviceOrderService.completeServiceExecutionItems(validInput);

            expect(serviceOrderRepository.completeExecutedItems).toHaveBeenCalledWith(validInput.executedItemIds, tx);
            expect(serviceOrderRepository.completeServiceExecutionIfAllItemsDone).toHaveBeenCalledWith(
                validInput.serviceExecutionId,
                tx,
            );
            expect(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).toHaveBeenCalledWith(
                "uuid-service-order-123",
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).not.toHaveBeenCalled();
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should complete items, complete the execution and transition the SO to AWAITING_DELIVERY when all approved items are done", async () => {
            const { tx } = setupCompleteExecutionMocks();
            vi.mocked(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).mockResolvedValue(true);

            await serviceOrderService.completeServiceExecutionItems(validInput);

            expect(serviceOrderRepository.completeExecutedItems).toHaveBeenCalledWith(validInput.executedItemIds, tx);
            expect(serviceOrderRepository.completeServiceExecutionIfAllItemsDone).toHaveBeenCalledWith(
                validInput.serviceExecutionId,
                tx,
            );
            expect(serviceOrderRepository.areAllApprovedQuoteItemsExecutedByServiceOrderId).toHaveBeenCalledWith(
                "uuid-service-order-123",
                tx,
            );
            expect(serviceOrderRepository.updateServiceOrderStatus).toHaveBeenCalledWith(
                {
                    serviceOrderId: "uuid-service-order-123",
                    expectedStatuses: ["IN_MAINTENANCE"],
                    toStatus: "AWAITING_DELIVERY",
                },
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: "uuid-service-order-123",
                    fromStatus: "IN_MAINTENANCE",
                    toStatus: "AWAITING_DELIVERY",
                    changeSource: "USER",
                    changedById: validInput.performedBy.id,
                },
                tx,
            );
        });

        it("should allow an ADMIN who is not the execution owner to complete items", async () => {
            const { tx } = setupCompleteExecutionMocks();

            const adminInput: CompleteServiceExecutionItemsInput = {
                ...validInput,
                performedBy: { id: "uuid-admin-456", role: "ADMIN" },
            };

            await serviceOrderService.completeServiceExecutionItems(adminInput);

            expect(serviceOrderRepository.completeExecutedItems).toHaveBeenCalledWith(validInput.executedItemIds, tx);
        });
    });

    describe("deliverServiceOrder", () => {
        const validInput: DeliverServiceOrderInput = {
            serviceOrderId: "uuid-service-order-123",
            deliveredById: "uuid-user-123",
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "AWAITING_DELIVERY",
            createdById: "uuid-user-456",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const setupDeliverServiceOrderMocks = () => {
            const tx = {} as any;

            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(getPrisma).mockReturnValue({
                $transaction: vi.fn(async (callback) => callback(tx)),
            } as any);
            vi.mocked(serviceOrderRepository.deliverServiceOrderById).mockResolvedValue(true);
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockResolvedValue({
                id: "uuid-history-123",
                serviceOrderId: mockServiceOrderRecord.id,
                fromStatus: "AWAITING_DELIVERY",
                toStatus: "DELIVERED",
                changeSource: "USER",
                changedById: validInput.deliveredById,
                createdAt: new Date(),
            });

            return { tx };
        };

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toThrow(error);

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if service order is not AWAITING_DELIVERY", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue({
                ...mockServiceOrderRecord,
                status: "IN_MAINTENANCE",
            });

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is not in AWAITING_DELIVERY status",
                });

            expect(getPrisma).not.toHaveBeenCalled();
        });

        it("should throw CONFLICT if deliverServiceOrderById returns false (race condition)", async () => {
            const { tx } = setupDeliverServiceOrderMocks();
            vi.mocked(serviceOrderRepository.deliverServiceOrderById).mockResolvedValue(false);

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 409,
                    message: "Service order is no longer in AWAITING_DELIVERY",
                });

            expect(serviceOrderRepository.deliverServiceOrderById).toHaveBeenCalledWith(
                validInput.serviceOrderId,
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).not.toHaveBeenCalled();
        });

        it("should propagate error when createServiceOrderStatusHistory fails", async () => {
            const { tx } = setupDeliverServiceOrderMocks();
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(error);

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: validInput.serviceOrderId,
                    fromStatus: "AWAITING_DELIVERY",
                    toStatus: "DELIVERED",
                    changeSource: "USER",
                    changedById: validInput.deliveredById,
                },
                tx,
            );
        });

        it("should throw UNAUTHORIZED if changed_by foreign key is violated", async () => {
            const dbError = new Error("Foreign key constraint failed");
            setupDeliverServiceOrderMocks();
            vi.mocked(serviceOrderRepository.createServiceOrderStatusHistory).mockRejectedValue(dbError);
            vi.mocked(isForeignKeyConstraintOn).mockImplementation(
                (_error, field) => field === "changed_by",
            );

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toMatchObject({
                    statusCode: 401,
                    code: "USER_NOT_FOUND",
                    message: "Authenticated user no longer exists",
                });

            expect(isForeignKeyConstraintOn).toHaveBeenCalledWith(dbError, "changed_by");
        });

        it("should propagate error if it is not a known constraint violation", async () => {
            const error = new Error("fake error");
            setupDeliverServiceOrderMocks();
            vi.mocked(serviceOrderRepository.deliverServiceOrderById).mockRejectedValue(error);
            vi.mocked(isForeignKeyConstraintOn).mockReturnValue(false);

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .rejects.toThrow(error);
        });

        it("should deliver the service order and record the status history in a transaction", async () => {
            const { tx } = setupDeliverServiceOrderMocks();

            await expect(serviceOrderService.deliverServiceOrder(validInput))
                .resolves.toBeUndefined();

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.deliverServiceOrderById).toHaveBeenCalledWith(
                validInput.serviceOrderId,
                tx,
            );
            expect(serviceOrderRepository.createServiceOrderStatusHistory).toHaveBeenCalledWith(
                {
                    serviceOrderId: validInput.serviceOrderId,
                    fromStatus: "AWAITING_DELIVERY",
                    toStatus: "DELIVERED",
                    changeSource: "USER",
                    changedById: validInput.deliveredById,
                },
                tx,
            );
        });
    });

    describe("listServiceOrdersStatusHistoryByServiceOrderId", () => {
        const validInput: ListServiceOrdersStatusHistoryByServiceOrderIdInput = {
            serviceOrderId: "uuid-service-order-123",
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "WAITING_DIAGNOSIS",
            createdById: "uuid-user-123",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockHistory = [
            {
                id: "uuid-history-1",
                serviceOrderId: validInput.serviceOrderId,
                fromStatus: null,
                toStatus: "WAITING_DIAGNOSIS",
                changeSource: "USER",
                changedById: "uuid-user-123",
                createdAt: new Date("2026-01-01T10:00:00Z"),
            },
            {
                id: "uuid-history-2",
                serviceOrderId: validInput.serviceOrderId,
                fromStatus: "AWAITING_APPROVAL",
                toStatus: "AWAITING_MAINTENANCE",
                changeSource: "USER",
                changedById: "uuid-user-123",
                createdAt: new Date("2026-01-01T11:00:00Z"),
            },
        ] as ServiceOrderStatusHistoryRecord[];

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId).mockRejectedValue(error);

            await expect(serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId(validInput))
                .rejects.toThrow(error);
        });

        it("should return the status history when the service order exists", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId).mockResolvedValue(mockHistory);

            const result = await serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId(validInput);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockHistory);
        });

        it("should return an empty array when the service order exists but has no history", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listServiceOrdersStatusHistoryByServiceOrderId).mockResolvedValue([]);

            const result = await serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId(validInput);

            expect(result).toEqual([]);
        });
    });

    describe("getServiceExecutionWithItemsById", () => {
        const serviceExecutionId = "uuid-execution-123";

        const mockExecution = {
            id: serviceExecutionId,
            serviceOrderId: "uuid-service-order-123",
            performedById: "uuid-user-123",
            startedAt: new Date(),
            completedAt: null,
            executedItems: [
                {
                    id: "uuid-executed-1",
                    serviceExecutionId,
                    quoteItemId: "uuid-item-1",
                    createdAt: new Date(),
                    completedAt: null,
                },
            ],
        } as ServiceExecutionWithItems;

        it("should throw if serviceOrderRepository.findServiceExecutionWithItemsById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockRejectedValue(error);

            await expect(serviceOrderService.getServiceExecutionWithItemsById(serviceExecutionId))
                .rejects.toThrow(error);
        });

        it("should throw NOT_FOUND if service execution does not exist", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(null);

            await expect(serviceOrderService.getServiceExecutionWithItemsById(serviceExecutionId))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service execution not found",
                });
        });

        it("should return the service execution with its executed items", async () => {
            vi.mocked(serviceOrderRepository.findServiceExecutionWithItemsById).mockResolvedValue(mockExecution);

            const result = await serviceOrderService.getServiceExecutionWithItemsById(serviceExecutionId);

            expect(serviceOrderRepository.findServiceExecutionWithItemsById).toHaveBeenCalledWith(serviceExecutionId);
            expect(result).toBe(mockExecution);
        });
    });

    describe("listServiceExecutionWithItemsByServiceOrderId", () => {
        const validInput: ListServiceExecutionWithItemsByServiceOrderIdInput = {
            serviceOrderId: "uuid-service-order-123",
        };

        const mockServiceOrderRecord = {
            id: validInput.serviceOrderId,
            customerId: "uuid-customer-123",
            deviceId: "uuid-device-123",
            reportedProblem: "Screen is cracked and touch is not responding.",
            status: "IN_MAINTENANCE",
            createdById: "uuid-user-123",
            cancelledAt: null,
            cancelReason: null,
            finishedAt: null,
            createdAt: new Date(),
            updatedAt: null,
        } as ServiceOrderRecord;

        const mockExecutions = [
            {
                id: "uuid-execution-1",
                serviceOrderId: validInput.serviceOrderId,
                performedById: "uuid-user-123",
                startedAt: new Date("2026-01-01T10:00:00Z"),
                completedAt: null,
                executedItems: [
                    {
                        id: "uuid-executed-1",
                        serviceExecutionId: "uuid-execution-1",
                        quoteItemId: "uuid-item-1",
                        createdAt: new Date(),
                        completedAt: null,
                    },
                ],
            },
        ] as ServiceExecutionWithItems[];

        it("should throw if serviceOrderRepository.findById fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockRejectedValue(error);

            await expect(serviceOrderService.listServiceExecutionWithItemsByServiceOrderId(validInput))
                .rejects.toThrow(error);

            expect(serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw NOT_FOUND if service order does not exist", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(null);

            await expect(serviceOrderService.listServiceExecutionWithItemsByServiceOrderId(validInput))
                .rejects.toMatchObject({
                    statusCode: 404,
                    message: "Service order not found",
                });

            expect(serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId).not.toHaveBeenCalled();
        });

        it("should throw if serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId fails", async () => {
            const error = new Error("fake error");
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId).mockRejectedValue(error);

            await expect(serviceOrderService.listServiceExecutionWithItemsByServiceOrderId(validInput))
                .rejects.toThrow(error);
        });

        it("should return the executions when the service order exists", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId).mockResolvedValue(mockExecutions);

            const result = await serviceOrderService.listServiceExecutionWithItemsByServiceOrderId(validInput);

            expect(serviceOrderRepository.findById).toHaveBeenCalledWith(validInput.serviceOrderId);
            expect(serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId).toHaveBeenCalledWith(validInput);
            expect(result).toBe(mockExecutions);
        });

        it("should return an empty array when the service order exists but has no executions", async () => {
            vi.mocked(serviceOrderRepository.findById).mockResolvedValue(mockServiceOrderRecord);
            vi.mocked(serviceOrderRepository.listServiceExecutionWithItemsByServiceOrderId).mockResolvedValue([]);

            const result = await serviceOrderService.listServiceExecutionWithItemsByServiceOrderId(validInput);

            expect(result).toEqual([]);
        });
    });
});