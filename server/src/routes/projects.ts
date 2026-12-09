import type { FastifyInstance } from 'fastify';
import {
  CreatePhaseSchema,
  CreateProjectSchema,
  CreateTaskSchema,
  LinkProjectItemSchema,
  UpdatePhaseSchema,
  UpdateProjectItemSchema,
  UpdateProjectSchema,
  UpdateTaskSchema,
} from '@workbench/shared';
import { handleZodOrError, type AppContext } from './helpers.js';

export function registerProjectRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/projects', async () => {
    return { projects: ctx.projectRepo.listProjects() };
  });

  app.post('/api/projects', async (req, reply) => {
    try {
      const parsed = CreateProjectSchema.parse(req.body);
      const created = ctx.projectRepo.createProject(parsed);
      return reply.code(201).send({ project: created });
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const project =
      ctx.projectRepo.getProjectById(req.params.id) ??
      ctx.projectRepo.getProjectBySlug(req.params.id);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    return { project };
  });

  app.patch<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    try {
      const parsed = UpdateProjectSchema.parse(req.body);
      const updated = ctx.projectRepo.updateProject(req.params.id, parsed);
      if (!updated) return reply.code(404).send({ error: 'Project not found' });
      return { project: updated };
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (req, reply) => {
    const deleted = ctx.projectRepo.deleteProject(req.params.id);
    if (!deleted) return reply.code(404).send({ error: 'Project not found' });
    return { deleted: true };
  });

  // --- Phases ---
  app.post<{ Params: { projectId: string } }>(
    '/api/projects/:projectId/phases',
    async (req, reply) => {
      try {
        const parsed = CreatePhaseSchema.parse(req.body);
        const phase = ctx.projectRepo.createPhase(req.params.projectId, parsed);
        if (!phase) return reply.code(404).send({ error: 'Project not found' });
        return reply.code(201).send({ phase });
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.patch<{ Params: { id: string } }>('/api/phases/:id', async (req, reply) => {
    try {
      const parsed = UpdatePhaseSchema.parse(req.body);
      const phase = ctx.projectRepo.updatePhase(req.params.id, parsed);
      if (!phase) return reply.code(404).send({ error: 'Phase not found' });
      return { phase };
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/phases/:id', async (req, reply) => {
    const deleted = ctx.projectRepo.deletePhase(req.params.id);
    if (!deleted) return reply.code(404).send({ error: 'Phase not found' });
    return { deleted: true };
  });

  // --- Tasks ---
  app.post<{ Params: { projectId: string } }>(
    '/api/projects/:projectId/tasks',
    async (req, reply) => {
      try {
        const parsed = CreateTaskSchema.parse(req.body);
        const task = ctx.projectRepo.createTask(req.params.projectId, parsed);
        if (!task) return reply.code(404).send({ error: 'Project not found' });
        return reply.code(201).send({ task });
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.patch<{ Params: { id: string } }>('/api/tasks/:id', async (req, reply) => {
    try {
      const parsed = UpdateTaskSchema.parse(req.body);
      const task = ctx.projectRepo.updateTask(req.params.id, parsed);
      if (!task) return reply.code(404).send({ error: 'Task not found' });
      return { task };
    } catch (err) {
      return handleZodOrError(err, reply);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/tasks/:id', async (req, reply) => {
    const deleted = ctx.projectRepo.deleteTask(req.params.id);
    if (!deleted) return reply.code(404).send({ error: 'Task not found' });
    return { deleted: true };
  });

  // --- Project Item Links ---
  app.post<{ Params: { projectId: string } }>(
    '/api/projects/:projectId/items',
    async (req, reply) => {
      try {
        const parsed = LinkProjectItemSchema.parse(req.body);
        const project = ctx.projectRepo.getProjectById(req.params.projectId);
        if (!project) return reply.code(404).send({ error: 'Project not found' });
        const item = ctx.catalogRepo.findById(parsed.itemId);
        if (!item) return reply.code(404).send({ error: 'Catalog item not found' });

        const linkId = ctx.projectRepo.linkItem(req.params.projectId, parsed);
        return reply.code(201).send({ linkId });
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.patch<{ Params: { linkId: string } }>(
    '/api/project-items/:linkId',
    async (req, reply) => {
      try {
        const parsed = UpdateProjectItemSchema.parse(req.body);
        const ok = ctx.projectRepo.updateProjectItem(req.params.linkId, parsed);
        if (!ok) return reply.code(404).send({ error: 'Project item link not found' });
        return { updated: true };
      } catch (err) {
        return handleZodOrError(err, reply);
      }
    }
  );

  app.delete<{ Params: { linkId: string } }>(
    '/api/project-items/:linkId',
    async (req, reply) => {
      const ok = ctx.projectRepo.unlinkProjectItem(req.params.linkId);
      if (!ok) return reply.code(404).send({ error: 'Project item link not found' });
      return { deleted: true };
    }
  );
}
