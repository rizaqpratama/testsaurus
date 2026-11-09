import { Injectable } from '@nestjs/common';
import { JiraService } from '../../jira/jira.service';
import { TicketReader, type TicketCredentials } from '../domain/ticket-reader';

/** Jira implementation of the ticket reader port. */
@Injectable()
export class JiraTicketReaderAdapter extends TicketReader {
  constructor(private readonly jira: JiraService) {
    super();
  }

  get isEnabled(): boolean {
    return this.jira.isEnabled;
  }

  getTicket(ticketId: string, credentials?: TicketCredentials) {
    return this.jira.getTicket(ticketId, credentials);
  }

  getTicketWithSubtasks(ticketId: string, credentials?: TicketCredentials) {
    return this.jira.getTicketWithSubtasks(ticketId, credentials);
  }
}
