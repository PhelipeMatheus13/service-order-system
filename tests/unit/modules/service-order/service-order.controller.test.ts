// (Node built‑ins)
import { beforeEach, describe, expect, it, vi } from "vitest";
// (Types)
import {
    ServiceOrderRecord,
    DiagnosisRecord,
    FindingRecord,
    QuoteRecord,
    QuoteItemWithComponents,
    ServiceExecutionWithItems,
    ServiceOrderStatusHistoryRecord
} from "../../../../src/modules/service-order/service-order.types.js";
// (local modules)
import serviceOrderController from "../../../../src/modules/service-order/service-order.controller.js";
import serviceOrderService from "../../../../src/modules/service-order/service-order.service.js";
import { Prisma } from "../../../../src/generated/prisma/client.js";

vi.mock("../../../../src/modules/service-order/service-order.service.js");

describe("Service Order Controller (Unit)", () => {
    let req: any;
    let res: any;
    let next: any;

    beforeEach(() => {
        req = { body: {}, params: {}, query: {}, user: {} };
        res = {
            status: vi.fn().mockReturnThis(),
            json: vi.fn().mockReturnThis(),
        };
        next = vi.fn();
        vi.clearAllMocks();
    });

    describe("CreateServiceOrder", () => {
        it("should return 201 on successful creation", async () => {
            req.user = { id: "uuid-user-123" };
            req.body = {
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
            };

            const mockServiceOrderRecord = {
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
            } as ServiceOrderRecord;

            vi.mocked(serviceOrderService).createServiceOrder.mockResolvedValue(mockServiceOrderRecord);

            await serviceOrderController.createServiceOrder(req, res, next);

            expect(serviceOrderService.createServiceOrder).toHaveBeenCalledWith({
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
                createdById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockServiceOrderRecord,
                message: "Service order created successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });
    });

    describe("getServiceOrderById", () => {
        it("should return 200 with service order data", async () => {
            req.params.id = "uuid-123";

            const mockServiceOrderRecord = {
                id: "uuid-123",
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

            vi.mocked(serviceOrderService).getServiceOrderById.mockResolvedValue(mockServiceOrderRecord);

            await serviceOrderController.getServiceOrderById(req, res, next);

            expect(serviceOrderService.getServiceOrderById).toHaveBeenCalledWith("uuid-123");
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockServiceOrderRecord,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.getServiceOrderById(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Service order ID is required",
            }));
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("listServiceOrders", () => {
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

        it("should return 200 with service orders data and pass all filters to the service", async () => {
            req.query = {
                limit: "10",
                customerId: "uuid-customer-123",
                deviceId: "uuid-device-123",
                status: "AWAITING_QUOTE",
            };

            vi.mocked(serviceOrderService).listServiceOrders.mockResolvedValue(mockServiceOrders);

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(serviceOrderService.listServiceOrders).toHaveBeenCalledWith({
                options: {
                    limit: 10,
                    customerId: "uuid-customer-123",
                    deviceId: "uuid-device-123",
                    statuses: ["AWAITING_QUOTE"],
                },
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockServiceOrders,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should default all filters to null when no query params are provided", async () => {
            req.query = {};

            vi.mocked(serviceOrderService).listServiceOrders.mockResolvedValue([]);

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(serviceOrderService.listServiceOrders).toHaveBeenCalledWith({
                options: {
                    limit: null,
                    customerId: null,
                    deviceId: null,
                    statuses: null,
                },
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: [],
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should accept a single status query param and wrap it in an array", async () => {
            req.query = { status: "IN_MAINTENANCE" };

            vi.mocked(serviceOrderService).listServiceOrders.mockResolvedValue(mockServiceOrders);

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(serviceOrderService.listServiceOrders).toHaveBeenCalledWith({
                options: {
                    limit: null,
                    customerId: null,
                    deviceId: null,
                    statuses: ["IN_MAINTENANCE"],
                },
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(next).not.toHaveBeenCalled();
        });

        it("should accept multiple statuses as an array query param", async () => {
            req.query = { status: ["AWAITING_QUOTE", "IN_MAINTENANCE", "AWAITING_DELIVERY"] };

            vi.mocked(serviceOrderService).listServiceOrders.mockResolvedValue(mockServiceOrders);

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(serviceOrderService.listServiceOrders).toHaveBeenCalledWith({
                options: {
                    limit: null,
                    customerId: null,
                    deviceId: null,
                    statuses: ["AWAITING_QUOTE", "IN_MAINTENANCE", "AWAITING_DELIVERY"],
                },
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest when a single invalid status is provided", async () => {
            req.query = { status: "NOT_A_REAL_STATUS" };

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Invalid status filter",
                details: { invalidStatuses: ["NOT_A_REAL_STATUS"] },
            }));
            expect(serviceOrderService.listServiceOrders).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should call next with badRequest and report every invalid status in details", async () => {
            req.query = { status: ["AWAITING_QUOTE", "NOT_A_REAL_STATUS", "IN_MAINTENANCE", "NOT_A_REAL_STATUS_2"] };

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Invalid status filter",
                details: { invalidStatuses: ["NOT_A_REAL_STATUS", "NOT_A_REAL_STATUS_2"] },
            }));
            expect(serviceOrderService.listServiceOrders).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.query = {};

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).listServiceOrders.mockRejectedValue(error);

            await serviceOrderController.listServiceOrders(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("cancelServiceOrder", () => {
        it("should return 200 on successful cancellation", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                reason: "Customer requested cancellation.",
            };

            vi.mocked(serviceOrderService).cancelServiceOrder.mockResolvedValue();

            await serviceOrderController.cancelServiceOrder(req, res, next);

            expect(serviceOrderService.cancelServiceOrder).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
                reason: "Customer requested cancellation.",
                cancelById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Service order successfully cancelled",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = { reason: "Customer requested cancellation." };

            await serviceOrderController.cancelServiceOrder(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "service order ID is required",
            }));
            expect(serviceOrderService.cancelServiceOrder).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };
            req.body = { reason: "Customer requested cancellation." };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).cancelServiceOrder.mockRejectedValue(error);

            await serviceOrderController.cancelServiceOrder(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("CreateDiagnosis", () => {
        it("should return 201 on successful diagnosis creation", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };

            const mockDiagnosisRecord = {
                id: "uuid-diagnosis-123",
                serviceOrderId: "uuid-service-order-123",
                createdById: "uuid-user-123",
                result: null,
                completedById: null,
                completedAt: null,
                createdAt: new Date(),
            } as DiagnosisRecord;

            vi.mocked(serviceOrderService).startDiagnosis.mockResolvedValue(mockDiagnosisRecord);

            await serviceOrderController.startDiagnosis(req, res, next);

            expect(serviceOrderService.startDiagnosis).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
                createdById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockDiagnosisRecord,
                message: "Diagnosis successfully created",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };

            await serviceOrderController.startDiagnosis(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "service order ID is required",
            }));
            expect(serviceOrderService.startDiagnosis).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).startDiagnosis.mockRejectedValue(error);

            await serviceOrderController.startDiagnosis(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("getDiagnosisById", () => {
        it("should return 200 with diagnosis data", async () => {
            req.params.id = "uuid-diagnosis-123";

            const mockDiagnosisRecord = {
                id: "uuid-diagnosis-123",
                serviceOrderId: "uuid-service-order-123",
                createdById: "uuid-user-123",
                result: null,
                completedById: null,
                completedAt: null,
                createdAt: new Date(),
            } as DiagnosisRecord;

            vi.mocked(serviceOrderService).getDiagnosisById.mockResolvedValue(mockDiagnosisRecord);

            await serviceOrderController.getDiagnosisById(req, res, next);

            expect(serviceOrderService.getDiagnosisById).toHaveBeenCalledWith("uuid-diagnosis-123");
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockDiagnosisRecord,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.getDiagnosisById(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Diagnosis ID is required",
            }));
            expect(serviceOrderService.getDiagnosisById).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("getDiagnosisByServiceOrderId", () => {
        it("should return 200 with diagnosis data", async () => {
            req.params.id = "uuid-service-order-123";

            const mockDiagnosisRecord = {
                id: "uuid-diagnosis-123",
                serviceOrderId: "uuid-service-order-123",
                createdById: "uuid-user-123",
                result: null,
                completedById: null,
                completedAt: null,
                createdAt: new Date(),
            } as DiagnosisRecord;

            vi.mocked(serviceOrderService).getDiagnosisByServiceOrderId.mockResolvedValue(mockDiagnosisRecord);

            await serviceOrderController.getDiagnosisByServiceOrderId(req, res, next);

            expect(serviceOrderService.getDiagnosisByServiceOrderId).toHaveBeenCalledWith("uuid-service-order-123");
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockDiagnosisRecord,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.getDiagnosisByServiceOrderId(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Service order ID is required",
            }));
            expect(serviceOrderService.getDiagnosisByServiceOrderId).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("createFinding", () => {
        it("should return 201 on successful finding creation", async () => {
            req.params.id = "uuid-diagnosis-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery capacity below expected level.",
                repairable: true,
            };

            const mockFindingRecord = {
                id: "uuid-finding-123",
                diagnosisId: "uuid-diagnosis-123",
                createdById: "uuid-user-123",
                description: "Battery capacity below expected level.",
                repairable: true,
                createdAt: new Date(),
                updatedAt: null,
            } as FindingRecord;

            vi.mocked(serviceOrderService).createFinding.mockResolvedValue(mockFindingRecord);

            await serviceOrderController.createFinding(req, res, next);

            expect(serviceOrderService.createFinding).toHaveBeenCalledWith({
                diagnosisId: "uuid-diagnosis-123",
                description: "Battery capacity below expected level.",
                repairable: true,
                createdById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockFindingRecord,
                message: "Finding successfully created",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.body = {
                description: "Battery capacity below expected level.",
                repairable: true,
            };

            await serviceOrderController.createFinding(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Diagnosis ID is required",
            }));
            expect(serviceOrderService.createFinding).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-diagnosis-123";
            req.body = {
                description: "Battery capacity below expected level.",
                repairable: true,
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).createFinding.mockRejectedValue(error);

            await serviceOrderController.createFinding(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("updateFinding", () => {
        it("should return 200 on successful finding update", async () => {
            req.params.id = "uuid-finding-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery capacity critically below expected level",
                repairable: false,
            };

            const mockFindingRecord = {
                id: "uuid-finding-123",
                diagnosisId: "uuid-diagnosis-123",
                createdById: "uuid-user-456",
                description: "Battery capacity critically below expected level",
                repairable: false,
                createdAt: new Date(),
                updatedAt: new Date(),
                updatedById: "uuid-user-123",
            } as FindingRecord;

            vi.mocked(serviceOrderService).updateFinding.mockResolvedValue(mockFindingRecord);

            await serviceOrderController.updateFinding(req, res, next);

            expect(serviceOrderService.updateFinding).toHaveBeenCalledWith({
                findingId: "uuid-finding-123",
                description: "Battery capacity critically below expected level",
                repairable: false,
                updatedById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockFindingRecord,
                message: "Finding successfully updated",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery capacity critically below expected level",
                repairable: false,
            };

            await serviceOrderController.updateFinding(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Finding ID is required",
            }));
            expect(serviceOrderService.updateFinding).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-finding-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery capacity critically below expected level",
                repairable: false,
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).updateFinding.mockRejectedValue(error);

            await serviceOrderController.updateFinding(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("deleteFinding", () => {
        it("should return 200 on successful finding deletion", async () => {
            req.params.id = "uuid-finding-123";

            vi.mocked(serviceOrderService).deleteFinding.mockResolvedValue(undefined);

            await serviceOrderController.deleteFinding(req, res, next);

            expect(serviceOrderService.deleteFinding).toHaveBeenCalledWith("uuid-finding-123");

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Finding successfully deleted",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.deleteFinding(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Finding ID is required",
            }));
            expect(serviceOrderService.deleteFinding).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-finding-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).deleteFinding.mockRejectedValue(error);

            await serviceOrderController.deleteFinding(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("completeDiagnosis", () => {
        it("should return 200 on successful diagnosis completion", async () => {
            req.params.id = "uuid-diagnosis-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                result: "FAULT_FOUND",
            };

            const mockDiagnosisRecord = {
                id: "uuid-diagnosis-123",
                serviceOrderId: "uuid-service-order-123",
                createdById: "uuid-user-456",
                completedById: "uuid-user-123",
                result: "FAULT_FOUND",
                createdAt: new Date(),
                completedAt: new Date(),
            } as DiagnosisRecord;

            vi.mocked(serviceOrderService).completeDiagnosis.mockResolvedValue(mockDiagnosisRecord);

            await serviceOrderController.completeDiagnosis(req, res, next);

            expect(serviceOrderService.completeDiagnosis).toHaveBeenCalledWith({
                diagnosisId: "uuid-diagnosis-123",
                result: "FAULT_FOUND",
                completedById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockDiagnosisRecord,
                message: "Diagnosis successfully completed",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                result: "FAULT_FOUND",
            };

            await serviceOrderController.completeDiagnosis(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Diagnosis ID is required",
            }));
            expect(serviceOrderService.completeDiagnosis).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-diagnosis-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                result: "FAULT_FOUND",
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).completeDiagnosis.mockRejectedValue(error);

            await serviceOrderController.completeDiagnosis(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("listFindingsByDiagnosisId", () => {
        it("should return 200 with findings data", async () => {
            req.params.id = "uuid-diagnosis-123";

            const mockFindings = [
                {
                    id: "uuid-finding-1",
                    diagnosisId: "uuid-diagnosis-123",
                    createdById: "uuid-user-456",
                    description: "Battery capacity below expected level",
                    repairable: true,
                    createdAt: new Date(),
                    updatedAt: null,
                    updatedById: null,
                },
                {
                    id: "uuid-finding-2",
                    diagnosisId: "uuid-diagnosis-123",
                    createdById: "uuid-user-456",
                    description: "Motherboard corrosion",
                    repairable: false,
                    createdAt: new Date(),
                    updatedAt: null,
                    updatedById: null,
                },
            ] as FindingRecord[];

            vi.mocked(serviceOrderService).listFindingsByDiagnosisId.mockResolvedValue(mockFindings);

            await serviceOrderController.listFindingsByDiagnosisId(req, res, next);

            expect(serviceOrderService.listFindingsByDiagnosisId).toHaveBeenCalledWith({
                diagnosisId: "uuid-diagnosis-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockFindings,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should return 200 with an empty array when the diagnosis has no findings", async () => {
            req.params.id = "uuid-diagnosis-123";

            vi.mocked(serviceOrderService).listFindingsByDiagnosisId.mockResolvedValue([]);

            await serviceOrderController.listFindingsByDiagnosisId(req, res, next);

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: [],
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.listFindingsByDiagnosisId(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Diagnosis ID is required",
            }));
            expect(serviceOrderService.listFindingsByDiagnosisId).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-diagnosis-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).listFindingsByDiagnosisId.mockRejectedValue(error);

            await serviceOrderController.listFindingsByDiagnosisId(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("createQuote", () => {
        it("should return 201 on successful quote creation", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                diagnosisId: "uuid-diagnosis-123",
            };

            const mockQuoteRecord = {
                id: "uuid-quote-123",
                serviceOrderId: "uuid-service-order-123",
                diagnosisId: "uuid-diagnosis-123",
                status: "DRAFT",
                submittedAt: null,
                respondedAt: null,
                createdById: "uuid-user-123",
                createdAt: new Date(),
                updatedAt: null,
            } as QuoteRecord;

            vi.mocked(serviceOrderService).createQuote.mockResolvedValue(mockQuoteRecord);

            await serviceOrderController.createQuote(req, res, next);

            expect(serviceOrderService.createQuote).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
                diagnosisId: "uuid-diagnosis-123",
                createdById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuoteRecord,
                message: "Quote successfully created",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                diagnosisId: "uuid-diagnosis-123",
            };

            await serviceOrderController.createQuote(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Service order ID is required",
            }));
            expect(serviceOrderService.createQuote).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                diagnosisId: "uuid-diagnosis-123",
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).createQuote.mockRejectedValue(error);

            await serviceOrderController.createQuote(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("createQuoteItemAndComponents", () => {
        it("should return 201 on successful quote item creation", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                findingId: "uuid-finding-123",
                description: "Battery replacement",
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

            const mockQuoteItem = {
                id: "uuid-quote-item-123",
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

            vi.mocked(serviceOrderService).createQuoteItemAndComponents.mockResolvedValue(mockQuoteItem);

            await serviceOrderController.createQuoteItem(req, res, next);

            expect(serviceOrderService.createQuoteItemAndComponents).toHaveBeenCalledWith({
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
                    {
                        type: "LABOR",
                        description: "Battery replacement labor",
                        quantity: 1,
                        unitPrice: 20.0,
                    },
                ],
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuoteItem,
                message: "Quote item successfully created",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                findingId: "uuid-finding-123",
                description: "Battery replacement",
                components: [
                    {
                        type: "PART",
                        description: "Battery",
                        quantity: 1,
                        unitPrice: 80.0,
                    },
                ],
            };

            await serviceOrderController.createQuoteItem(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.createQuoteItemAndComponents).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                findingId: "uuid-finding-123",
                description: "Battery replacement",
                components: [
                    {
                        type: "PART",
                        description: "Battery",
                        quantity: 1,
                        unitPrice: 80.0,
                    },
                ],
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).createQuoteItemAndComponents.mockRejectedValue(error);

            await serviceOrderController.createQuoteItem(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("getQuoteById", () => {
        it("should return 200 with quote data", async () => {
            req.params.id = "uuid-quote-123";

            const mockQuoteRecord = {
                id: "uuid-quote-123",
                serviceOrderId: "uuid-service-order-123",
                diagnosisId: "uuid-diagnosis-123",
                status: "DRAFT",
                submittedAt: null,
                respondedAt: null,
                createdById: "uuid-user-123",
                createdAt: new Date(),
                updatedAt: null,
            } as QuoteRecord;

            vi.mocked(serviceOrderService).getQuoteById.mockResolvedValue(mockQuoteRecord);

            await serviceOrderController.getQuoteById(req, res, next);

            expect(serviceOrderService.getQuoteById).toHaveBeenCalledWith("uuid-quote-123");
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuoteRecord,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.getQuoteById(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.getQuoteById).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).getQuoteById.mockRejectedValue(error);

            await serviceOrderController.getQuoteById(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("listQuotesByServiceOrderId", () => {
        it("should return 200 with quotes data", async () => {
            req.params.id = "uuid-service-order-123";

            const mockQuotes = [
                {
                    id: "uuid-quote-1",
                    serviceOrderId: "uuid-service-order-123",
                    diagnosisId: "uuid-diagnosis-123",
                    status: "SUPERSEDED",
                    submittedAt: new Date(),
                    respondedAt: null,
                    createdById: "uuid-user-123",
                    createdAt: new Date(),
                    updatedAt: null,
                },
                {
                    id: "uuid-quote-2",
                    serviceOrderId: "uuid-service-order-123",
                    diagnosisId: "uuid-diagnosis-123",
                    status: "DRAFT",
                    submittedAt: null,
                    respondedAt: null,
                    createdById: "uuid-user-123",
                    createdAt: new Date(),
                    updatedAt: null,
                },
            ] as QuoteRecord[];

            vi.mocked(serviceOrderService).listQuotesByServiceOrderId.mockResolvedValue(mockQuotes);

            await serviceOrderController.listQuotesByServiceOrderId(req, res, next);

            expect(serviceOrderService.listQuotesByServiceOrderId).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
            });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuotes,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.listQuotesByServiceOrderId(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Service order ID is required",
            }));
            expect(serviceOrderService.listQuotesByServiceOrderId).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).listQuotesByServiceOrderId.mockRejectedValue(error);

            await serviceOrderController.listQuotesByServiceOrderId(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("getQuoteItemById", () => {
        it("should return 200 with quote item and components", async () => {
            req.params.id = "uuid-quote-item-123";

            const mockQuoteItem = {
                id: "uuid-quote-item-123",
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

            vi.mocked(serviceOrderService).getQuoteItemById.mockResolvedValue(mockQuoteItem);

            await serviceOrderController.getQuoteItemById(req, res, next);

            expect(serviceOrderService.getQuoteItemById).toHaveBeenCalledWith("uuid-quote-item-123");
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuoteItem,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.getQuoteItemById(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote item ID is required",
            }));
            expect(serviceOrderService.getQuoteItemById).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-item-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).getQuoteItemById.mockRejectedValue(error);

            await serviceOrderController.getQuoteItemById(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("listQuoteItemsWithComponentsByQuoteId", () => {
        it("should return 200 with quote items and components", async () => {
            req.params.id = "uuid-quote-123";

            const mockQuoteItems = [
                {
                    id: "uuid-quote-item-1",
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

            vi.mocked(serviceOrderService).listQuoteItemsWithComponentsByQuoteId.mockResolvedValue(mockQuoteItems);

            await serviceOrderController.listQuoteItemsWithComponentsByQuoteId(req, res, next);

            expect(serviceOrderService.listQuoteItemsWithComponentsByQuoteId).toHaveBeenCalledWith({
                quoteId: "uuid-quote-123",
            });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuoteItems,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.listQuoteItemsWithComponentsByQuoteId(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.listQuoteItemsWithComponentsByQuoteId).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).listQuoteItemsWithComponentsByQuoteId.mockRejectedValue(error);

            await serviceOrderController.listQuoteItemsWithComponentsByQuoteId(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("updateQuoteItemAndComponents", () => {
        it("should return 200 on successful update", async () => {
            req.params.id = "uuid-quote-item-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery replacement (updated)",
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

            const mockUpdatedQuoteItem = {
                id: "uuid-quote-item-123",
                quoteId: "uuid-quote-123",
                findingId: "uuid-finding-123",
                description: "Battery replacement (updated)",
                decision: "PENDING",
                createdById: "uuid-user-456",
                createdAt: new Date(),
                updatedById: "uuid-user-123",
                updatedAt: new Date(),
                quoteItemComponents: [
                    {
                        id: "uuid-component-1",
                        quoteItemId: "uuid-quote-item-123",
                        type: "PART",
                        description: "Battery",
                        quantity: 2,
                        unitPrice: new Prisma.Decimal(80),
                        createdAt: new Date(),
                        updatedAt: new Date(),
                    },
                ],
            } as QuoteItemWithComponents;

            vi.mocked(serviceOrderService).updateQuoteItemAndComponents.mockResolvedValue(mockUpdatedQuoteItem);

            await serviceOrderController.updateQuoteItemAndComponents(req, res, next);

            expect(serviceOrderService.updateQuoteItemAndComponents).toHaveBeenCalledWith({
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
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockUpdatedQuoteItem,
                message: "Quote item successfully updated",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: null,
                components: [],
            };

            await serviceOrderController.updateQuoteItemAndComponents(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote item ID is required",
            }));
            expect(serviceOrderService.updateQuoteItemAndComponents).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-item-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: null,
                components: [],
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).updateQuoteItemAndComponents.mockRejectedValue(error);

            await serviceOrderController.updateQuoteItemAndComponents(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("deleteQuoteItem", () => {
        it("should return 200 on successful deletion", async () => {
            req.params.id = "uuid-quote-item-123";

            vi.mocked(serviceOrderService).deleteQuoteItem.mockResolvedValue(undefined);

            await serviceOrderController.deleteQuoteItem(req, res, next);

            expect(serviceOrderService.deleteQuoteItem).toHaveBeenCalledWith("uuid-quote-item-123");
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Quote item successfully deleted",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.deleteQuoteItem(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote item ID is required",
            }));
            expect(serviceOrderService.deleteQuoteItem).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-item-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).deleteQuoteItem.mockRejectedValue(error);

            await serviceOrderController.deleteQuoteItem(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("requestQuoteSubmission", () => {
        it("should return 200 on successful submission request", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };

            vi.mocked(serviceOrderService).requestQuoteSubmission.mockResolvedValue(undefined);

            await serviceOrderController.requestQuoteSubmission(req, res, next);

            expect(serviceOrderService.requestQuoteSubmission).toHaveBeenCalledWith({
                quoteId: "uuid-quote-123",
                submissionRequestedBy: "uuid-user-123",
            });
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Quote submission requested successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };

            await serviceOrderController.requestQuoteSubmission(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.requestQuoteSubmission).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).requestQuoteSubmission.mockRejectedValue(error);

            await serviceOrderController.requestQuoteSubmission(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("reviseQuote", () => {
        it("should return 201 on successful quote revision", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };

            const mockNewQuoteRecord = {
                id: "uuid-new-quote-123",
                serviceOrderId: "uuid-service-order-123",
                diagnosisId: "uuid-diagnosis-123",
                status: "DRAFT",
                submittedAt: null,
                respondedAt: null,
                createdById: "uuid-user-123",
                createdAt: new Date(),
                updatedAt: null,
            } as QuoteRecord;

            vi.mocked(serviceOrderService).reviseQuote.mockResolvedValue(mockNewQuoteRecord);

            await serviceOrderController.reviseQuote(req, res, next);

            expect(serviceOrderService.reviseQuote).toHaveBeenCalledWith({
                quoteId: "uuid-quote-123",
                revisedById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockNewQuoteRecord,
                message: "Quote successfully revised",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };

            await serviceOrderController.reviseQuote(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.reviseQuote).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).reviseQuote.mockRejectedValue(error);

            await serviceOrderController.reviseQuote(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("quoteDecision", () => {
        it("should return 200 on successful decision", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                    { quoteItemId: "uuid-item-2", decision: "APPROVED" },
                ],
            };

            vi.mocked(serviceOrderService).quoteDecision.mockResolvedValue(undefined);

            await serviceOrderController.quoteDecision(req, res, next);

            expect(serviceOrderService.quoteDecision).toHaveBeenCalledWith({
                quoteId: "uuid-quote-123",
                decisionRegisteredById: "uuid-user-123",
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                    { quoteItemId: "uuid-item-2", decision: "APPROVED" },
                ],
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Quote decision successfully processed",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                ],
            };

            await serviceOrderController.quoteDecision(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.quoteDecision).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                itemDecisions: [
                    { quoteItemId: "uuid-item-1", decision: "APPROVED" },
                ],
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).quoteDecision.mockRejectedValue(error);

            await serviceOrderController.quoteDecision(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("createPreApprovedServiceOrder", () => {
        it("should return 201 on successful creation", async () => {
            req.user = { id: "uuid-user-123" };
            req.body = {
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
            };

            const mockServiceOrderRecord = {
                id: "uuid-service-order-123",
                customerId: "uuid-customer-123",
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
                status: "AWAITING_QUOTE",
                createdById: "uuid-user-123",
                cancelledAt: null,
                cancelReason: null,
                finishedAt: null,
                createdAt: new Date(),
                updatedAt: null,
            } as ServiceOrderRecord;

            const mockQuoteRecord = {
                id: "uuid-quote-123",
                serviceOrderId: "uuid-service-order-123",
                diagnosisId: null,
                status: "DRAFT",
                submittedAt: null,
                respondedAt: null,
                createdById: "uuid-user-123",
                createdAt: new Date(),
                updatedAt: null,
            } as QuoteRecord;

            const mockResult = {
                serviceOrder: mockServiceOrderRecord,
                quote: mockQuoteRecord,
            };

            vi.mocked(serviceOrderService).createPreApprovedServiceOrder.mockResolvedValue(mockResult);

            await serviceOrderController.createPreApprovedServiceOrder(req, res, next);

            expect(serviceOrderService.createPreApprovedServiceOrder).toHaveBeenCalledWith({
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
                createdById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockResult,
                message: "Pre-approved service order created successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.user = { id: "uuid-user-123" };
            req.body = {
                deviceId: "uuid-device-123",
                reportedProblem: "Screen is cracked and touch is not responding.",
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).createPreApprovedServiceOrder.mockRejectedValue(error);

            await serviceOrderController.createPreApprovedServiceOrder(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("createPreApprovedQuoteItemAndComponents", () => {
        it("should return 201 on successful creation", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery replacement",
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

            const mockQuoteItem = {
                id: "uuid-quote-item-123",
                quoteId: "uuid-quote-123",
                findingId: null,
                description: "Battery replacement",
                decision: "APPROVED",
                createdById: "uuid-user-123",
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

            vi.mocked(serviceOrderService).createPreApprovedQuoteItemAndComponents.mockResolvedValue(mockQuoteItem);

            await serviceOrderController.createPreApprovedQuoteItemAndComponents(req, res, next);

            expect(serviceOrderService.createPreApprovedQuoteItemAndComponents).toHaveBeenCalledWith({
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
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockQuoteItem,
                message: "Pre-approved quote item and components created successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery replacement",
                components: [
                    {
                        type: "PART",
                        description: "Battery",
                        quantity: 1,
                        unitPrice: 80.0,
                    },
                ],
            };

            await serviceOrderController.createPreApprovedQuoteItemAndComponents(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.createPreApprovedQuoteItemAndComponents).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                description: "Battery replacement",
                components: [
                    {
                        type: "PART",
                        description: "Battery",
                        quantity: 1,
                        unitPrice: 80.0,
                    },
                ],
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).createPreApprovedQuoteItemAndComponents.mockRejectedValue(error);

            await serviceOrderController.createPreApprovedQuoteItemAndComponents(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("finalizePreApprovedQuote", () => {
        it("should return 200 on successful finalization", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };

            vi.mocked(serviceOrderService).finalizePreApprovedQuote.mockResolvedValue(undefined);

            await serviceOrderController.finalizePreApprovedQuote(req, res, next);

            expect(serviceOrderService.finalizePreApprovedQuote).toHaveBeenCalledWith({
                quoteId: "uuid-quote-123",
                finalizedById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Pre-approved quote finalized successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };

            await serviceOrderController.finalizePreApprovedQuote(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Quote ID is required",
            }));
            expect(serviceOrderService.finalizePreApprovedQuote).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-quote-123";
            req.user = { id: "uuid-user-123" };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).finalizePreApprovedQuote.mockRejectedValue(error);

            await serviceOrderController.finalizePreApprovedQuote(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("createServiceExecutionWithItems", () => {
        it("should return 200 on successful creation", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                quoteItemIds: ["uuid-item-1", "uuid-item-2"],
            };

            const mockExecution = {
                id: "uuid-execution-123",
                serviceOrderId: "uuid-service-order-123",
                performedById: "uuid-user-123",
                startedAt: new Date(),
                completedAt: null,
                executedItems: [
                    { id: "uuid-executed-1", serviceExecutionId: "uuid-execution-123", quoteItemId: "uuid-item-1", createdAt: new Date(), completedAt: null },
                    { id: "uuid-executed-2", serviceExecutionId: "uuid-execution-123", quoteItemId: "uuid-item-2", createdAt: new Date(), completedAt: null },
                ],
            } as ServiceExecutionWithItems;

            vi.mocked(serviceOrderService).createServiceExecutionWithItems.mockResolvedValue(mockExecution);

            await serviceOrderController.createServiceExecutionWithItems(req, res, next);

            expect(serviceOrderService.createServiceExecutionWithItems).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
                performedById: "uuid-user-123",
                quoteItemIds: ["uuid-item-1", "uuid-item-2"],
            });

            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockExecution,
                message: "Service execution with items created successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };
            req.body = {
                quoteItemIds: ["uuid-item-1"],
            };

            await serviceOrderController.createServiceExecutionWithItems(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Service order ID is required",
            }));
            expect(serviceOrderService.createServiceExecutionWithItems).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };
            req.body = {
                quoteItemIds: ["uuid-item-1"],
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).createServiceExecutionWithItems.mockRejectedValue(error);

            await serviceOrderController.createServiceExecutionWithItems(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("completeServiceExecutionItems", () => {
        it("should return 200 on successful completion", async () => {
            req.params.id = "uuid-execution-123";
            req.user = { id: "uuid-user-123", role: "TECHNICIAN" };
            req.body = {
                executedItemIds: ["uuid-executed-1", "uuid-executed-2"],
            };

            vi.mocked(serviceOrderService).completeServiceExecutionItems.mockResolvedValue(undefined);

            await serviceOrderController.completeServiceExecutionItems(req, res, next);

            expect(serviceOrderService.completeServiceExecutionItems).toHaveBeenCalledWith({
                serviceExecutionId: "uuid-execution-123",
                executedItemIds: ["uuid-executed-1", "uuid-executed-2"],
                performedBy: { id: "uuid-user-123", role: "TECHNICIAN" },
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Service execution items completed successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123", role: "TECHNICIAN" };
            req.body = {
                executedItemIds: ["uuid-executed-1"],
            };

            await serviceOrderController.completeServiceExecutionItems(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Service execution ID is required",
            }));
            expect(serviceOrderService.completeServiceExecutionItems).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-execution-123";
            req.user = { id: "uuid-user-123", role: "TECHNICIAN" };
            req.body = {
                executedItemIds: ["uuid-executed-1"],
            };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).completeServiceExecutionItems.mockRejectedValue(error);

            await serviceOrderController.completeServiceExecutionItems(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("deliverServiceOrder", () => {
        it("should return 200 on successful delivery", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };

            vi.mocked(serviceOrderService).deliverServiceOrder.mockResolvedValue(undefined);

            await serviceOrderController.deliverServiceOrder(req, res, next);

            expect(serviceOrderService.deliverServiceOrder).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
                deliveredById: "uuid-user-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                message: "Service order delivered successfully",
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};
            req.user = { id: "uuid-user-123" };

            await serviceOrderController.deliverServiceOrder(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Service order ID is required",
            }));
            expect(serviceOrderService.deliverServiceOrder).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";
            req.user = { id: "uuid-user-123" };

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).deliverServiceOrder.mockRejectedValue(error);

            await serviceOrderController.deliverServiceOrder(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("listServiceOrdersStatusHistory", () => {
        it("should return 200 with the status history", async () => {
            req.params.id = "uuid-service-order-123";

            const mockHistory = [
                {
                    id: "uuid-history-1",
                    serviceOrderId: "uuid-service-order-123",
                    fromStatus: null,
                    toStatus: "WAITING_DIAGNOSIS",
                    changeSource: "USER",
                    changedById: "uuid-user-123",
                    createdAt: new Date(),
                },
            ] as ServiceOrderStatusHistoryRecord[];

            vi.mocked(serviceOrderService).listServiceOrdersStatusHistoryByServiceOrderId.mockResolvedValue(mockHistory);

            await serviceOrderController.listServiceOrdersStatusHistory(req, res, next);

            expect(serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId).toHaveBeenCalledWith({
                serviceOrderId: "uuid-service-order-123",
            });

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockHistory,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.listServiceOrdersStatusHistory(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Service order ID is required",
            }));
            expect(serviceOrderService.listServiceOrdersStatusHistoryByServiceOrderId).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-service-order-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).listServiceOrdersStatusHistoryByServiceOrderId.mockRejectedValue(error);

            await serviceOrderController.listServiceOrdersStatusHistory(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });

    describe("getServiceExecutionWithItemsById", () => {
        it("should return 200 with the service execution and its items", async () => {
            req.params.id = "uuid-execution-123";

            const mockExecutionWithItems = {
                id: "uuid-execution-123",
                serviceOrderId: "uuid-service-order-123",
                performedById: "uuid-user-123",
                startedAt: new Date(),
                completedAt: null,
                executedItems: [
                    { id: "uuid-executed-1", serviceExecutionId: "uuid-execution-123", quoteItemId: "uuid-item-1", createdAt: new Date(), completedAt: null },
                    { id: "uuid-executed-2", serviceExecutionId: "uuid-execution-123", quoteItemId: "uuid-item-2", createdAt: new Date(), completedAt: null },
                ],
            } as ServiceExecutionWithItems;

            vi.mocked(serviceOrderService).getServiceExecutionWithItemsById.mockResolvedValue(mockExecutionWithItems);

            await serviceOrderController.getServiceExecutionWithItemsById(req, res, next);

            expect(serviceOrderService.getServiceExecutionWithItemsById).toHaveBeenCalledWith("uuid-execution-123");

            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: mockExecutionWithItems,
            });
            expect(next).not.toHaveBeenCalled();
        });

        it("should call next with badRequest error if id is missing", async () => {
            req.params = {};

            await serviceOrderController.getServiceExecutionWithItemsById(req, res, next);

            expect(next).toHaveBeenCalledWith(expect.objectContaining({
                statusCode: 400,
                code: "BAD_REQUEST",
                message: "Service execution ID is required",
            }));
            expect(serviceOrderService.getServiceExecutionWithItemsById).not.toHaveBeenCalled();
            expect(res.status).not.toHaveBeenCalled();
        });

        it("should propagate error when service fails", async () => {
            req.params.id = "uuid-execution-123";

            const error = new Error("Service error");
            vi.mocked(serviceOrderService).getServiceExecutionWithItemsById.mockRejectedValue(error);

            await serviceOrderController.getServiceExecutionWithItemsById(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
            expect(res.status).not.toHaveBeenCalled();
        });
    });
});