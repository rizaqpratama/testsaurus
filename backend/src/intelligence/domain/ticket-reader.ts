export interface Ticket {
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string;
}

export interface TicketCredentials {
  token: string;
  userEmail?: string;
}

/** Port for reading issue-tracker tickets as input to generation and chat. */
export abstract class TicketReader {
  abstract get isEnabled(): boolean;
  abstract getTicket(ticketId: string, credentials?: TicketCredentials): Promise<Ticket>;
  abstract getTicketWithSubtasks(
    ticketId: string,
    credentials?: TicketCredentials,
  ): Promise<{ parent: Ticket; subTasks: Ticket[] }>;
}
