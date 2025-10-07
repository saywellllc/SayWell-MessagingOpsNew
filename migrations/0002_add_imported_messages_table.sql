
CREATE TABLE "imported_messages" (
  "id" serial PRIMARY KEY NOT NULL,
  "msg_date" timestamp NOT NULL,
  "message_text" text NOT NULL,
  "from_phone" text NOT NULL,
  "to_phone" text NOT NULL,
  "relationship_id" integer,
  "sender_id" integer,
  "receiver_id" integer,
  "imported_at" timestamp DEFAULT now(),
  "import_batch" text
);
