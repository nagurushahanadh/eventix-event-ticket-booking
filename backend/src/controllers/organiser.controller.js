const { z } = require("zod");
const organiserService = require("../services/organiser.service");

const createEventSchema = z
  .object({
    movieId: z.string().trim().min(1).max(100).optional(),
    movieTitle: z.string().trim().min(2).max(150).optional(),
    language: z.string().trim().min(2).max(40).optional(),
    genre: z.string().trim().min(2).max(80).optional(),
    duration: z.number().int().min(30).max(360).optional(),
    description: z.string().trim().min(10).max(1000).optional(),
    posterUrl: z
      .string()
      .trim()
      .url()
      .refine((v) => /^https?:\/\//i.test(v), "Poster URL must use http or https")
      .optional()
      .or(z.literal("")),
    screenId: z.string().trim().min(1).max(100),
    startTime: z.string().trim().min(1),
    capacity: z.number().int().min(10).max(200),
    basePrice: z.number().int().min(5000).max(500000),
    premiumPrice: z.number().int().min(5000).max(500000).optional(),
    reclinerPrice: z.number().int().min(5000).max(500000).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.movieId && !data.movieTitle) {
      ctx.addIssue({
        code: "custom",
        path: ["movieTitle"],
        message: "Select an existing movie or provide an event/movie title",
      });
    }
    if (!data.movieId && !data.duration) {
      ctx.addIssue({
        code: "custom",
        path: ["duration"],
        message: "Duration (30–360 minutes) is required for a new movie/event",
      });
    }
    if (Number.isNaN(Date.parse(data.startTime))) {
      ctx.addIssue({
        code: "custom",
        path: ["startTime"],
        message: "Provide a valid ISO screening date and start time",
      });
    }
  });

function handleError(error, res) {
  if (error.status) {
    return res.status(error.status).json({
      message: error.message,
    });
  }

  console.error("Organiser error:", error.message);
  return res.status(500).json({
    message: "Organiser operation failed",
  });
}

async function getContext(req, res) {
  try {
    const context = await organiserService.getOrganiserContext(
      req.user.id,
      req.user.role
    );
    return res.json(context);
  } catch (error) {
    return handleError(error, res);
  }
}

async function listEvents(req, res) {
  try {
    const events = await organiserService.listOrganiserEvents(
      req.user.id,
      req.user.role
    );
    return res.json({ count: events.length, events });
  } catch (error) {
    return handleError(error, res);
  }
}

async function createEvent(req, res) {
  try {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message:
          parsed.error.issues[0]?.message || "Invalid event configuration",
        errors: parsed.error.issues,
      });
    }

    const result = await organiserService.createEvent(
      req.user.id,
      parsed.data
    );

    return res.status(201).json({
      message: "Screening event created successfully",
      ...result,
    });
  } catch (error) {
    return handleError(error, res);
  }
}

async function deleteEvent(req, res) {
  try {
    const deleted = await organiserService.deleteEvent(
      req.user.id,
      req.user.role,
      req.params.id
    );
    return res.json({
      message: "Screening event removed",
      deleted,
    });
  } catch (error) {
    return handleError(error, res);
  }
}

module.exports = {
  getContext,
  listEvents,
  createEvent,
  deleteEvent,
};
