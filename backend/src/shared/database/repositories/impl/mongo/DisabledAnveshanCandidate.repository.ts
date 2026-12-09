import { Injectable } from '@nestjs/common';
import { ClientSession } from 'mongoose';
import {
  EntityFilter,
  FindAllOptions,
  PaginatedResult,
  QueryBuilderInterface,
  UpdateResult,
} from '@/shared/database/abstractions/base.repository';
import { Candidate } from '@/shared/database/mongodb/schemas/anveshan.schema';
import { IAnveshanCandidateRepository } from '../../IAnveshCandidate.repository';

/**
 * No-op repository used when IS_ENABLED_ANVESHAN=false so NestJS DI
 * remains satisfied without opening ANVESHAN_CONNECTION.
 */
@Injectable()
export class DisabledAnveshanCandidateRepository implements IAnveshanCandidateRepository {
  async findByPhone(_phone: string | null): Promise<Candidate | null> {
    return null;
  }

  async findAll(_filter: EntityFilter<Candidate>, _options?: FindAllOptions<Candidate>): Promise<Candidate[]> {
    return [];
  }

  async findOne(_filter: EntityFilter<Candidate>, _session?: ClientSession): Promise<Candidate | null> {
    return null;
  }

  async findById(_id: string): Promise<Candidate | null> {
    return null;
  }

  async create(_data: Partial<Candidate>, _session?: ClientSession): Promise<Candidate> {
    throw new Error('Anveshan feature is disabled');
  }

  async update(_id: Object, _data: Partial<Candidate>, _session?: ClientSession): Promise<Candidate | null> {
    throw new Error('Anveshan feature is disabled');
  }

  async updateMany(_filter: EntityFilter<Candidate>, _data: Partial<Candidate>, _session?: ClientSession): Promise<UpdateResult> {
    return { affected: 0 };
  }

  async delete(_id: string): Promise<boolean> {
    return false;
  }

  async count(): Promise<number> {
    return 0;
  }

  async decrement(_filter: EntityFilter<Candidate>, _field: string, _amount: number, _session?: ClientSession): Promise<void> {
    // no-op when disabled
  }

  async increment(_filter: EntityFilter<Candidate>, _field: string, _amount: number, _session?: ClientSession): Promise<void> {
    // no-op when disabled
  }

  async findAndCount(
    _filter: EntityFilter<Candidate>,
    options?: FindAllOptions<Candidate>,
  ): Promise<PaginatedResult<Candidate>> {
    return {
      data: [],
      total: 0,
      page: options?.pagination?.page ?? 1,
      limit: options?.pagination?.limit ?? 20,
      totalPages: 0,
    };
  }

  async find(_filter?: EntityFilter<Candidate>): Promise<Candidate[]> {
    return [];
  }

  async save(_entity: Partial<Candidate>, _session?: ClientSession): Promise<Candidate> {
    throw new Error('Anveshan feature is disabled');
  }

  createQueryBuilder(_alias: string): QueryBuilderInterface<Candidate> {
    throw new Error('Anveshan feature is disabled');
  }
}
